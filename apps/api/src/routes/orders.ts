import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requireAuth, type AuthUser } from '../lib/auth';
import { normalizePhone } from '../lib/phone';
import { ensureProfile } from '../lib/profiles';
import { addressSchema, serializeOrder } from '../lib/orders';
import {
  RETURN_REASONS,
  checkEligibility,
  priceReturnLines,
  serializeReturn,
} from '../lib/returns';

function userIdOf(req: FastifyRequest): string {
  return (req as FastifyRequest & { userId?: string }).userId!;
}

function authUserOf(req: FastifyRequest): AuthUser {
  return (req as FastifyRequest & { authUser?: AuthUser }).authUser!;
}

/**
 * Attach orders this customer placed before they were linked to their account.
 *
 * Checkout only stamps `customer_id` when the browser sends its Supabase token, so anything
 * bought as a guest — or placed while an older build omitted that header — lands with a null
 * customer and disappears from the account page even though the contact details match.
 * Claiming on read repairs those rows once, permanently.
 *
 * Only Supabase-verified identities are matched: signing in proves control of that email or
 * number, which is the same ownership test /v1/track applies, so this can't be used to pull
 * in a stranger's order. Phones are compared on their last 10 digits because the checkout
 * form stores whatever the customer typed ("+91 98765 43210") while Supabase stores E.164.
 */
async function claimUnlinkedOrders(user: AuthUser): Promise<void> {
  if (!db) return;
  const matchers = [];
  if (user.email) {
    matchers.push(sql`lower(${schema.orders.email}) = ${user.email.trim().toLowerCase()}`);
  }
  const phone = normalizePhone(user.phone);
  if (phone && phone.length >= 10) {
    matchers.push(
      sql`right(regexp_replace(${schema.orders.phone}, '[^0-9]', '', 'g'), 10) = ${phone.slice(-10)}`,
    );
  }
  if (!matchers.length) return;

  await ensureProfile(user);
  await db
    .update(schema.orders)
    .set({ customerId: user.id })
    .where(and(isNull(schema.orders.customerId), or(...matchers)));
}

/** Public tracking view — status + items + carrier link, no addresses/payment PII. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function trackingView(order: any) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    deliveryStatus: order.deliveryStatus,
    placedAt: order.placedAt,
    createdAt: order.createdAt,
    totalAmount: order.totalAmount,
    codAmount: order.codAmount,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: order.items.map((i: any) => ({
      productTitle: i.productTitle,
      variantTitle: i.variantTitle,
      quantity: i.quantity,
      totalAmount: i.totalAmount,
      imageUrl: i.imageUrl,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fulfillment: order.fulfillments[0]
      ? {
          carrier: order.fulfillments[0].carrier,
          trackingNumber: order.fulfillments[0].trackingNumber,
          trackingUrl: order.fulfillments[0].trackingUrl,
          shippedAt: order.fulfillments[0].shippedAt,
          deliveredAt: order.fulfillments[0].deliveredAt,
        }
      : null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    events: order.events.map((e: any) => ({ type: e.type, message: e.message, createdAt: e.createdAt })),
  };
}

/**
 * `/v1/track` query. Strings only: `?contact=a&contact=b` arrives as an array, which used to reach
 * `.trim()` and 500. Lengths are capped well above any real order number, email (RFC 5321: 254)
 * or phone number, so an oversized value is refused before it reaches the database.
 */
const trackQuerySchema = z.object({
  number: z.string().trim().min(1).max(40),
  contact: z.string().trim().min(1).max(254),
});

export async function orderRoutes(app: FastifyInstance) {
  // Guest order tracking — public. Match order number + phone OR email (Backend §7.1).
  // 10/min per IP: a correct guess returns an order's items and status, so this is the brake on
  // enumerating order numbers against a known phone or email. Still GET for existing clients; the
  // contact in the query string is kept out of logs by the request serializer (lib/log-redact.ts).
  app.get('/v1/track', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const parsed = trackQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'order number and contact required' });
    const number = parsed.data.number;
    const contact = parsed.data.contact.toLowerCase();

    const [order] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.orderNumber, number))
      .limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });
    const matches =
      (order.email ?? '').toLowerCase() === contact ||
      // Phones are stored normalised (+91…) since checkout started normalising them; older rows
      // may be raw. Compare both sides normalised so neither form misses.
      (!!order.phone && normalizePhone(order.phone) !== null && normalizePhone(order.phone) === normalizePhone(parsed.data.contact));
    if (!matches) return reply.code(404).send({ error: 'not found' });

    const full = await serializeOrder(order.id);
    return trackingView(full);
  });

  // Authenticated customer routes.
  app.register(async (customer) => {
    customer.addHook('preHandler', requireAuth);

    customer.get('/v1/orders', async (req) => {
      if (!db) return [];
      // Repair-on-read: pull in any guest orders that belong to this customer, so the
      // account page shows the full history and the detail/return routes can find them.
      try {
        await claimUnlinkedOrders(authUserOf(req));
      } catch (err) {
        // Never let the repair take the history down with it — worst case is the older
        // orders stay hidden for this request.
        req.log.error({ err }, '[orders] could not claim unlinked orders');
      }
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.customerId, userIdOf(req)))
        .orderBy(desc(schema.orders.createdAt))
        .limit(100);
      return rows.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        fulfillmentStatus: o.fulfillmentStatus,
        deliveryStatus: o.deliveryStatus,
        totalAmount: o.totalAmount,
        paymentMethod: o.paymentMethod,
        createdAt: o.createdAt,
        placedAt: o.placedAt,
      }));
    });

    customer.get<{ Params: { id: string } }>('/v1/orders/:id', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const [order] = await db
        .select()
        .from(schema.orders)
        .where(and(eq(schema.orders.id, req.params.id), eq(schema.orders.customerId, userIdOf(req))))
        .limit(1);
      if (!order) return reply.code(404).send({ error: 'not found' });
      return serializeOrder(order.id);
    });

    // Can this order be returned, and how much of each line is still returnable?
    customer.get<{ Params: { id: string } }>('/v1/orders/:id/returns', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const [order] = await db
        .select()
        .from(schema.orders)
        .where(and(eq(schema.orders.id, req.params.id), eq(schema.orders.customerId, userIdOf(req))))
        .limit(1);
      if (!order) return reply.code(404).send({ error: 'not found' });

      const [eligibility, rows] = await Promise.all([
        checkEligibility(order),
        db
          .select()
          .from(schema.returnRequests)
          .where(eq(schema.returnRequests.orderId, order.id))
          .orderBy(desc(schema.returnRequests.requestedAt)),
      ]);
      const returns = (await Promise.all(rows.map((r) => serializeReturn(r.id)))).filter(Boolean);
      return { eligibility, returns, reasons: RETURN_REASONS };
    });

    customer.post<{ Params: { id: string } }>('/v1/orders/:id/returns', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const body = z
        .object({
          items: z
            .array(z.object({ orderItemId: z.string().uuid(), quantity: z.number().int().min(1) }))
            .min(1),
          reason: z.enum(RETURN_REASONS),
          comment: z.string().max(1000).nullable().optional(),
        })
        .safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });

      const [order] = await db
        .select()
        .from(schema.orders)
        .where(and(eq(schema.orders.id, req.params.id), eq(schema.orders.customerId, userIdOf(req))))
        .limit(1);
      if (!order) return reply.code(404).send({ error: 'not found' });

      const eligibility = await checkEligibility(order);
      if (!eligibility.eligible) {
        return reply.code(422).send({ error: eligibility.reason ?? 'not_eligible' });
      }

      // Prices come from our own order_items rows — the client only chooses which lines.
      const priced = await priceReturnLines(order.id, body.data.items);
      if ('error' in priced) return reply.code(422).send({ error: priced.error });

      const created = await db.transaction(async (tx) => {
        const [ret] = await tx
          .insert(schema.returnRequests)
          .values({
            orderId: order.id,
            customerId: order.customerId,
            status: 'requested',
            reason: body.data.reason,
            comment: body.data.comment ?? null,
            refundAmount: priced.total,
            pickupAddress: order.shippingAddress,
          })
          .returning();
        await tx.insert(schema.returnItems).values(
          priced.lines.map((l) => ({
            returnId: ret!.id,
            orderItemId: l.orderItemId,
            variantId: l.variantId,
            quantity: l.quantity,
            refundAmount: l.refundAmount,
          })),
        );
        await tx.insert(schema.orderEvents).values({
          orderId: order.id,
          type: 'return_requested',
          message: `Return requested · ${priced.lines.reduce((s, l) => s + l.quantity, 0)} item(s) · ${body.data.reason}`,
          actor: 'customer',
        });
        return ret!;
      });

      return reply.code(201).send(await serializeReturn(created.id));
    });

    // Address book.
    customer.get('/v1/account/addresses', async (req) => {
      if (!db) return [];
      return db
        .select()
        .from(schema.addresses)
        .where(eq(schema.addresses.customerId, userIdOf(req)))
        .orderBy(desc(schema.addresses.isDefault));
    });

    customer.post('/v1/account/addresses', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const body = addressSchema
        .extend({ isDefault: z.boolean().optional() })
        .safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
      const userId = userIdOf(req);
      if (body.data.isDefault) {
        await db
          .update(schema.addresses)
          .set({ isDefault: false })
          .where(eq(schema.addresses.customerId, userId));
      }
      const [row] = await db
        .insert(schema.addresses)
        .values({
          customerId: userId,
          name: body.data.name,
          phone: body.data.phone,
          line1: body.data.line1,
          line2: body.data.line2 ?? null,
          city: body.data.city,
          state: body.data.state,
          pincode: body.data.pincode,
          country: body.data.country,
          isDefault: body.data.isDefault ?? false,
        })
        .returning();
      return reply.code(201).send(row);
    });

    customer.delete<{ Params: { id: string } }>('/v1/account/addresses/:id', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      await db
        .delete(schema.addresses)
        .where(
          and(eq(schema.addresses.id, req.params.id), eq(schema.addresses.customerId, userIdOf(req))),
        );
      return reply.code(204).send();
    });
  });
}
