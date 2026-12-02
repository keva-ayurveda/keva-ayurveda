/**
 * Cart loading, authorization and serialization (Backend §7.1, §4.4). Carts are owned by a signed
 * `session_token` (guests) or a `customer_id` (logged-in). Because carts/cart_items are RLS
 * deny-by-default, every cart mutation flows through the API (service role) and is authorized here
 * by matching the `x-cart-token` header or the JWT user.
 */
import crypto from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { db, schema } from '@store/db';
import { eq, inArray } from 'drizzle-orm';
import type { PaymentMethod, PrintPlacement } from '@store/core';
import { computeQuote, loadStoreConfig } from './pricing';
import { getUserId } from './auth';
import { CART_PREVIEW_TTL_SECONDS, signDesignUrl } from './design-assets';

export function newSessionToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

type CartRow = typeof schema.carts.$inferSelect;

/** Load a cart and verify the caller owns it (token match or JWT customer match). */
export async function loadAuthorizedCart(
  req: FastifyRequest,
  cartId: string,
): Promise<CartRow | null> {
  if (!db) return null;
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.id, cartId)).limit(1);
  if (!cart) return null;

  const token = (req.headers['x-cart-token'] as string | undefined) ?? undefined;
  if (token && cart.sessionToken && token === cart.sessionToken) return cart;

  if (cart.customerId) {
    const userId = await getUserId(req);
    if (userId && userId === cart.customerId) return cart;
  }
  return null;
}

export interface SerializedLine {
  id: string;
  variantId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string | null;
  sku: string | null;
  unitPriceAmount: number;
  compareAtAmount: number | null;
  quantity: number;
  lineTotal: number;
  imagePath: string | null;
  available: number;
  inStock: boolean;
  designAssetId: string | null;
  placement: PrintPlacement | null;
  designPreviewUrl: string | null;
}

export interface SerializedCart {
  id: string;
  token?: string;
  itemCount: number;
  lines: SerializedLine[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  totals: Awaited<ReturnType<typeof computeQuote>>;
  discountCode: string | null;
  discountError?: string | null;
}

function variantTitle(v: { option1: string | null; option2: string | null; option3: string | null }) {
  return [v.option1, v.option2, v.option3].filter(Boolean).join(' / ') || null;
}

/** Build the full cart payload: repriced lines + authoritative totals for the chosen method/code. */
export async function serializeCart(
  cartId: string,
  opts: { paymentMethod?: PaymentMethod; code?: string | null; token?: string } = {},
): Promise<SerializedCart> {
  const paymentMethod = opts.paymentMethod ?? 'prepaid';
  // Built on demand, not up front: pricing an empty cart costs its own round trips, and the
  // overwhelming majority of calls here are for carts that do have lines.
  const emptyCart = async (): Promise<SerializedCart> => ({
    id: cartId,
    token: opts.token,
    itemCount: 0,
    lines: [],
    totals: await computeQuote({ lines: [], paymentMethod }),
    discountCode: null,
  });
  if (!db) return emptyCart();

  // Lines, their variants and those variants' products in one round trip rather than three
  // chained ones. Both joins are LEFT: a line whose variant or product has since been deleted
  // still has to serialize (as an unavailable item), which an inner join would silently drop.
  // Ordered by id so the drawer renders the same sequence every time — an unordered read lets
  // Postgres reshuffle lines whenever a quantity update rewrites a row.
  const rows = await db
    .select({ item: schema.cartItems, variant: schema.variants, product: schema.products })
    .from(schema.cartItems)
    .leftJoin(schema.variants, eq(schema.variants.id, schema.cartItems.variantId))
    .leftJoin(schema.products, eq(schema.products.id, schema.variants.productId))
    .where(eq(schema.cartItems.cartId, cartId))
    .orderBy(schema.cartItems.id);
  if (!rows.length) return emptyCart();

  const items = rows.map((r) => r.item);
  const variantIds = items.map((i) => i.variantId);
  const productIds = Array.from(
    new Set(rows.map((r) => r.product?.id).filter((id): id is string => !!id)),
  );
  const designAssetIds = Array.from(
    new Set(items.map((i) => i.designAssetId).filter((id): id is string => !!id)),
  );
  // Media, stock, any attached designs and the current surcharge all hang off the ids resolved
  // above (or nothing at all, for the config) — none depend on each other.
  const [media, inventory, designs, storeConfig] = await Promise.all([
    productIds.length
      ? db.select().from(schema.productMedia).where(inArray(schema.productMedia.productId, productIds))
      : Promise.resolve([]),
    db.select().from(schema.inventoryLevels).where(inArray(schema.inventoryLevels.variantId, variantIds)),
    designAssetIds.length
      ? db.select().from(schema.designAssets).where(inArray(schema.designAssets.id, designAssetIds))
      : Promise.resolve([]),
    loadStoreConfig(),
  ]);
  // Signing is a Supabase Storage API call per path (cached — see design-assets.ts), so mint them
  // all in parallel rather than once per line sequentially.
  const designUrlByPath = new Map(
    await Promise.all(
      designs.map(
        async (d) => [d.storagePath, await signDesignUrl(d.storagePath, CART_PREVIEW_TTL_SECONDS)] as const,
      ),
    ),
  );
  const designById = new Map(designs.map((d) => [d.id, d]));

  const variantById = new Map(rows.filter((r) => r.variant).map((r) => [r.variant!.id, r.variant!]));
  const productById = new Map(rows.filter((r) => r.product).map((r) => [r.product!.id, r.product!]));
  const firstMediaByProduct = new Map<string, string>();
  for (const m of media.sort((a, b) => a.position - b.position)) {
    if (!firstMediaByProduct.has(m.productId)) firstMediaByProduct.set(m.productId, m.storagePath);
  }
  const availableByVariant = new Map<string, number>();
  for (const lvl of inventory) {
    availableByVariant.set(lvl.variantId, (availableByVariant.get(lvl.variantId) ?? 0) + lvl.available);
  }

  const lines: SerializedLine[] = [];
  for (const it of items) {
    const v = variantById.get(it.variantId);
    const p = v ? productById.get(v.productId) : undefined;
    const active = !!v && v.isActive && !!p && p.status === 'active';
    // Reprice from the current variant, plus the current custom-print surcharge for a
    // customized line — both can change after the line was added, and the cart always shows
    // today's price, not the one charged when it was first added. 'both' carries its own
    // (normally higher) surcharge; 'front' and 'back' share the single-side amount.
    const base = v ? v.priceAmount : it.unitPriceAmount;
    const surcharge = !it.designAssetId
      ? 0
      : it.placement === 'both'
        ? storeConfig.customPrintBothSidesSurchargeAmount
        : storeConfig.customPrintSingleSideSurchargeAmount;
    const unitPriceAmount = base + surcharge;
    const available = availableByVariant.get(it.variantId) ?? 0;
    lines.push({
      id: it.id,
      variantId: it.variantId,
      productHandle: p?.handle ?? '',
      productTitle: p?.title ?? 'Unavailable item',
      variantTitle: v ? variantTitle(v) : null,
      sku: v?.sku ?? null,
      unitPriceAmount,
      compareAtAmount: v?.compareAtAmount ?? null,
      quantity: it.quantity,
      lineTotal: unitPriceAmount * it.quantity,
      imagePath: p ? firstMediaByProduct.get(p.id) ?? null : null,
      available,
      inStock: active && available >= it.quantity,
      designAssetId: it.designAssetId,
      placement: it.placement,
      designPreviewUrl: it.designAssetId
        ? designUrlByPath.get(designById.get(it.designAssetId)?.storagePath ?? '') ?? null
        : null,
    });
  }

  let discountError: string | null | undefined;
  const totals = await computeQuote({
    lines: lines.map((l) => ({ unitPriceAmount: l.unitPriceAmount, quantity: l.quantity })),
    paymentMethod,
    code: opts.code,
  });
  if (opts.code && !totals.appliedDiscounts.some((d) => d.code?.toUpperCase() === opts.code!.toUpperCase())) {
    discountError = 'Code not valid for this cart';
  }

  return {
    id: cartId,
    token: opts.token,
    itemCount: lines.reduce((s, l) => s + l.quantity, 0),
    lines,
    totals,
    discountCode: opts.code ?? null,
    discountError,
  };
}
