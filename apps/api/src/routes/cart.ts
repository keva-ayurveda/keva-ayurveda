import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { PRINT_PLACEMENT, type PaymentMethod, type PrintPlacement } from '@store/core';
import { loadAuthorizedCart, newSessionToken, serializeCart } from '../lib/carts';
import { getUserId } from '../lib/auth';
import { getDesignAsset } from '../lib/design-assets';

function methodOf(v: unknown): PaymentMethod {
  return v === 'cod' ? 'cod' : 'prepaid';
}

/**
 * Load an active variant of an active product, or null. One join — the product check and the
 * custom-print eligibility flag (needed to validate designAssetId/placement below) ride along
 * rather than costing a second round trip.
 */
async function loadSellableVariant(variantId: string) {
  if (!db) return null;
  const [row] = await db
    .select({
      variant: schema.variants,
      productStatus: schema.products.status,
      customPrintEligible: schema.products.customPrintEligible,
    })
    .from(schema.variants)
    .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
    .where(eq(schema.variants.id, variantId))
    .limit(1);
  if (!row || !row.variant.isActive || row.productStatus !== 'active') return null;
  return { ...row.variant, customPrintEligible: row.customPrintEligible };
}

/**
 * A customPrintEligible variant requires a design on every line (mandatory, not optional
 * customization); a plain variant must not carry one. Also confirms the referenced design
 * actually exists, so a stale/garbage id can't silently attach to a line.
 */
async function validateCustomization(
  variant: { customPrintEligible: boolean },
  designAssetId: string | undefined,
  placement: PrintPlacement | undefined,
): Promise<string | null> {
  if (variant.customPrintEligible) {
    if (!designAssetId || !placement) return 'design_required';
    const asset = await getDesignAsset(designAssetId);
    if (!asset) return 'design_not_found';
  } else if (designAssetId || placement) {
    return 'design_not_allowed';
  }
  return null;
}

/**
 * Sellable stock for a variant: the sum of `available` across its inventory rows (a variant with
 * no row at all has none to sell — the same rule the cart uses when it flags a line inStock, and
 * the one checkout enforces, so a shopper is told here instead of at the very last step).
 */
async function availableStock(variantId: string): Promise<number> {
  const [row] = await db!
    .select({ total: sql<number>`COALESCE(SUM(${schema.inventoryLevels.available}), 0)::int` })
    .from(schema.inventoryLevels)
    .where(eq(schema.inventoryLevels.variantId, variantId));
  return row?.total ?? 0;
}

/** How many of a variant the cart already holds, across all of its lines (designs/placements). */
async function quantityInCart(cartId: string, variantId: string, exceptItemId?: string): Promise<number> {
  const rows = await db!
    .select({ id: schema.cartItems.id, quantity: schema.cartItems.quantity })
    .from(schema.cartItems)
    .where(and(eq(schema.cartItems.cartId, cartId), eq(schema.cartItems.variantId, variantId)));
  return rows.filter((r) => r.id !== exceptItemId).reduce((n, r) => n + r.quantity, 0);
}

/** The 409 body for a request that wants more than is in stock. `available` lets the UI say how many. */
function stockShortfall(available: number, inCart: number) {
  return available <= 0
    ? { error: 'out_of_stock', available: 0, inCart }
    : { error: 'insufficient_stock', available, inCart };
}

/** Cart endpoints — guest (session token) + customer. All writes are server-authoritative. */
export async function cartRoutes(app: FastifyInstance) {
  const addItemBody = z.object({
    variantId: z.string().uuid(),
    quantity: z.number().int().min(1).max(20).default(1),
    // Only valid together, and only for a customPrintEligible variant (checked server-side below
    // via validateCustomization) — never trust the client's say on whether a product requires one.
    designAssetId: z.string().uuid().optional(),
    placement: z.enum(PRINT_PLACEMENT).optional(),
  });

  // Create a cart (optionally seeded with a first line). Returns the session token once.
  app.post('/v1/carts', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const token = newSessionToken();
    const seed = addItemBody.safeParse(req.body);
    // Resolving the buyer is a Supabase round trip and the variant lookup is a DB one; neither
    // feeds the other, so they overlap. The cart insert needs the customer id, so it waits on
    // that alone rather than on both.
    const [customerId, seedVariant] = await Promise.all([
      getUserId(req),
      seed.success ? loadSellableVariant(seed.data.variantId) : Promise.resolve(null),
    ]);
    if (seed.success && seedVariant) {
      const err = await validateCustomization(seedVariant, seed.data.designAssetId, seed.data.placement);
      if (err) return reply.code(409).send({ error: err });
      // Before the cart row exists, so a refused add leaves no empty cart behind.
      const available = await availableStock(seedVariant.id);
      if (seed.data.quantity > available) return reply.code(409).send(stockShortfall(available, 0));
    }
    const [cart] = await db
      .insert(schema.carts)
      .values({ sessionToken: token, customerId: customerId ?? null })
      .returning();
    if (!cart) return reply.code(500).send({ error: 'could not create cart' });

    if (seed.success && seedVariant) {
      await db.insert(schema.cartItems).values({
        cartId: cart.id,
        variantId: seedVariant.id,
        quantity: seed.data.quantity,
        unitPriceAmount: seedVariant.priceAmount,
        designAssetId: seed.data.designAssetId ?? null,
        placement: seed.data.placement ?? null,
      });
    }
    const out = await serializeCart(cart.id, { token });
    return reply.code(201).send(out);
  });

  // Read a cart with authoritative totals for the chosen method/code.
  app.get<{ Params: { id: string }; Querystring: { method?: string; code?: string } }>(
    '/v1/carts/:id',
    async (req, reply) => {
      const cart = await loadAuthorizedCart(req, req.params.id);
      if (!cart) return reply.code(404).send({ error: 'not found' });
      return serializeCart(cart.id, {
        paymentMethod: methodOf(req.query.method),
        code: req.query.code ?? null,
      });
    },
  );

  // Add a line (upsert — increments quantity if the variant is already in the cart).
  app.post<{ Params: { id: string } }>('/v1/carts/:id/items', async (req, reply) => {
    const parsed = addItemBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid' });
    // Authorizing the cart and pricing the variant are independent lookups — the shopper
    // should not wait for one before the other starts.
    const [cart, variant] = await Promise.all([
      loadAuthorizedCart(req, req.params.id),
      loadSellableVariant(parsed.data.variantId),
    ]);
    if (!cart) return reply.code(404).send({ error: 'not found' });
    if (!variant) return reply.code(409).send({ error: 'variant unavailable' });
    const customErr = await validateCustomization(variant, parsed.data.designAssetId, parsed.data.placement);
    if (customErr) return reply.code(409).send({ error: customErr });

    // Refuse to put more of a variant in the cart than can be sold, counting what is already
    // there. (The upsert below is capped at 20 per line, separately.)
    const [available, held] = await Promise.all([
      availableStock(variant.id),
      quantityInCart(cart.id, variant.id),
    ]);
    if (held + parsed.data.quantity > available) {
      return reply.code(409).send(stockShortfall(available, held));
    }

    // One statement instead of read-then-write: the (cart_id, variant_id, design_asset_id,
    // placement) unique index (NULLS NOT DISTINCT — see schema.ts) does the upsert, so the
    // shopper waits on a single round trip and two taps in flight together can no longer both
    // miss the read and clobber each other's quantity.
    await db!
      .insert(schema.cartItems)
      .values({
        cartId: cart.id,
        variantId: variant.id,
        quantity: parsed.data.quantity,
        unitPriceAmount: variant.priceAmount,
        designAssetId: parsed.data.designAssetId ?? null,
        placement: parsed.data.placement ?? null,
      })
      .onConflictDoUpdate({
        target: [
          schema.cartItems.cartId,
          schema.cartItems.variantId,
          schema.cartItems.designAssetId,
          schema.cartItems.placement,
        ],
        set: {
          quantity: sql`LEAST(${schema.cartItems.quantity} + ${parsed.data.quantity}, 20)`,
          unitPriceAmount: variant.priceAmount,
        },
      });
    // updatedAt is not part of the payload, so the bump need not delay the response.
    const [, out] = await Promise.all([touchCart(cart.id), serializeCart(cart.id)]);
    return out;
  });

  // Update a line quantity (0 removes it).
  app.patch<{ Params: { id: string; itemId: string } }>(
    '/v1/carts/:id/items/:itemId',
    async (req, reply) => {
      const cart = await loadAuthorizedCart(req, req.params.id);
      if (!cart) return reply.code(404).send({ error: 'not found' });
      const body = z.object({ quantity: z.number().int().min(0).max(20) }).safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const cond = and(
        eq(schema.cartItems.id, req.params.itemId),
        eq(schema.cartItems.cartId, cart.id),
      );
      if (body.data.quantity === 0) {
        await db!.delete(schema.cartItems).where(cond);
      } else {
        // Raising a line past the stock is refused; lowering one is always allowed, so a line
        // that is already over (stock sold down since it was added) can still be fixed.
        const [line] = await db!
          .select({ variantId: schema.cartItems.variantId, quantity: schema.cartItems.quantity })
          .from(schema.cartItems)
          .where(cond)
          .limit(1);
        if (line && body.data.quantity > line.quantity) {
          const [available, others] = await Promise.all([
            availableStock(line.variantId),
            quantityInCart(cart.id, line.variantId, req.params.itemId),
          ]);
          if (others + body.data.quantity > available) {
            return reply.code(409).send(stockShortfall(available, others));
          }
        }
        await db!.update(schema.cartItems).set({ quantity: body.data.quantity }).where(cond);
      }
      const [, out] = await Promise.all([touchCart(cart.id), serializeCart(cart.id)]);
      return out;
    },
  );

  // Remove a line.
  app.delete<{ Params: { id: string; itemId: string } }>(
    '/v1/carts/:id/items/:itemId',
    async (req, reply) => {
      const cart = await loadAuthorizedCart(req, req.params.id);
      if (!cart) return reply.code(404).send({ error: 'not found' });
      await db!
        .delete(schema.cartItems)
        .where(
          and(eq(schema.cartItems.id, req.params.itemId), eq(schema.cartItems.cartId, cart.id)),
        );
      const [, out] = await Promise.all([touchCart(cart.id), serializeCart(cart.id)]);
      return out;
    },
  );

  // Validate a discount code against the cart; returns totals with the code applied (or an error).
  app.post<{ Params: { id: string } }>('/v1/carts/:id/discount', async (req, reply) => {
    const cart = await loadAuthorizedCart(req, req.params.id);
    if (!cart) return reply.code(404).send({ error: 'not found' });
    const body = z
      .object({ code: z.string().trim().max(64).nullable().optional(), method: z.string().optional() })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    return serializeCart(cart.id, {
      paymentMethod: methodOf(body.data.method),
      code: body.data.code ?? null,
    });
  });
}

async function touchCart(id: string) {
  await db!.update(schema.carts).set({ updatedAt: new Date() }).where(eq(schema.carts.id, id));
}
