import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { zEmail } from '../lib/validators';
import { and, asc, eq, gt, lt } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { loadAuthorizedCart, serializeCart } from '../lib/carts';
import { releaseStock, reserveStock } from '../lib/inventory';
import { heldUnits } from '../lib/inventory-rules';
import {
  addressSchema,
  confirmOrderPaid,
  ensureOrderSequence,
  nextOrderNumber,
  phoneSchema,
} from '../lib/orders';
import {
  DiscountUnavailableError,
  checkDiscountAvailable,
  redeemDiscount,
} from '../lib/discount-redemptions';
import { resolveServiceability } from '../lib/serviceability';
import { isFeatureEnabled } from '../lib/feature-flags';
import { sendOrderConfirmation } from '../lib/emails/order-confirmation';
import { notifyOrderEventDetached } from '../lib/notifications';
import { sendPurchaseEventDetached } from '../lib/meta-capi';
import {
  fetchPayment,
  razorpay,
  razorpayConfigured,
  razorpayKeyId,
  verifyPaymentSignature,
} from '../lib/razorpay';
import { getAuthUser } from '../lib/auth';
import { ensureProfile, backfillProfileContact } from '../lib/profiles';
import { rememberCheckoutAddress } from '../lib/addresses';
import {
  checkPrescriptionForCheckout,
  loadPrescriptionSettings,
  type PrescriptionMode,
  type PrescriptionRejection,
} from '../lib/prescriptions';
import { honourFormConsent, recordConsent, requestEvidence } from '../lib/consent'; // consent (Keva-owned, see CONSENT.md)

class OutOfStockError extends Error {}

/** The prescription stopped being usable between the pre-check and the order transaction. */
class PrescriptionInvalidError extends Error {
  constructor(readonly reason: PrescriptionRejection) {
    super('prescription_invalid');
  }
}

/** Is the prescription gate on for these lines? Settings are read only when a line needs one. */
async function prescriptionModeFor(lines: { rxRequired: boolean }[]): Promise<PrescriptionMode> {
  return lines.some((l) => l.rxRequired) ? (await loadPrescriptionSettings()).mode : 'off';
}

/** Razorpay rejects INR orders below ₹1.00 (100 paise) outright — see §7.1 adapter. */
const RAZORPAY_MIN_AMOUNT = 100;

/**
 * Idempotency-Key responses live in the idempotency_keys table, scoped to the cart, so a
 * double-submit returns the first attempt's order even when the retry lands on another instance
 * or after a deploy. Keys older than this are treated as unseen.
 */
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

type OrderRow = typeof schema.orders.$inferSelect;

/**
 * `paymentStatus === 'pending'` means "a Razorpay leg is still outstanding" for either method:
 * prepaid is always pending until the full amount clears, and COD is pending only while its
 * anti-RTO advance (Backend §9) hasn't been paid yet — once that lands it jumps straight to
 * `cod_pending` (confirmed, remainder due in cash) and never touches Razorpay again.
 */
async function buildCheckoutResponse(
  order: OrderRow,
  providerOrderId?: string | null,
  providerAmount?: number | null,
) {
  const base = {
    orderId: order.id,
    orderNumber: order.orderNumber,
    paymentMethod: order.paymentMethod,
    totalAmount: order.totalAmount,
    codAmount: order.codAmount,
    email: order.email,
    phone: order.phone,
  };
  if (order.paymentStatus !== 'pending') return base;
  let provider = providerOrderId ?? null;
  let amount = providerAmount ?? null;
  if ((!provider || amount == null) && db) {
    const [pay] = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.orderId, order.id))
      .limit(1);
    provider = provider ?? pay?.providerOrderId ?? null;
    amount = amount ?? pay?.amount ?? null;
  }
  return {
    ...base,
    razorpay: { keyId: razorpayKeyId, orderId: provider, amount: amount ?? order.totalAmount, currency: 'INR' },
  };
}

export async function checkoutRoutes(app: FastifyInstance) {
  // Live quote for the cart + chosen method/code (drives the cart + checkout summaries).
  app.post('/v1/checkout/quote', async (req, reply) => {
    const body = z
      .object({
        cartId: z.string().uuid(),
        paymentMethod: z.enum(['prepaid', 'cod']).default('prepaid'),
        code: z.string().trim().max(64).nullable().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const cart = await loadAuthorizedCart(req, body.data.cartId);
    if (!cart) return reply.code(404).send({ error: 'not found' });
    const snap = await serializeCart(cart.id, {
      paymentMethod: body.data.paymentMethod,
      code: body.data.code ?? null,
      customer: { customerId: cart.customerId },
    });
    const rxMode = await prescriptionModeFor(snap.lines);
    return {
      totals: snap.totals,
      lines: snap.lines,
      itemCount: snap.itemCount,
      discountError: snap.discountError ?? null,
      razorpayAvailable: razorpayConfigured,
      // Checkout will ask for `prescriptionId` (signed-in buyers only): 'upload' takes a pending
      // one, 'approved' needs an approved, unexpired one. Null when no line needs one.
      prescriptionMode: rxMode === 'off' ? null : rxMode,
    };
  });

  // Is this PIN deliverable, and does it support COD? Drives inline validation on the checkout
  // address form so the customer finds out before paying, not after.
  app.get('/v1/checkout/serviceability', async (req, reply) => {
    const query = z
      .object({ pincode: z.string().trim().max(10) })
      .safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid' });
    return resolveServiceability(query.data.pincode);
  });

  const checkoutBody = z.object({
    cartId: z.string().uuid(),
    // Required: it's the delivery channel for the order confirmation and the shipping/tracking
    // mail. An order we can't tell the customer about is a support ticket waiting to happen.
    email: zEmail,
    phone: phoneSchema,
    shippingAddress: addressSchema,
    billingAddress: addressSchema.nullable().optional(),
    paymentMethod: z.enum(['prepaid', 'cod']),
    code: z.string().trim().max(64).nullable().optional(),
    /** Consent for WhatsApp order updates, as ticked at checkout. Absent = consented. */
    whatsappOptIn: z.boolean().optional(),
    /**
     * Meta's `_fbp` / `_fbc` cookies, read from document.cookie by the storefront.
     *
     * They travel in the body rather than as cookies because the API is a different origin
     * from the storefront and would not receive them otherwise. They are snapshotted onto the
     * order so the prepaid Purchase — reported later from a Razorpay webhook — can still carry
     * the click that earned it.
     */
    fbp: z.string().max(200).optional(),
    fbc: z.string().max(500).optional(),
    /**
     * The buyer's own prescription (GET /v1/prescriptions), needed when the cart holds a
     * prescription-only item and the store's prescription gate is on (store-operations §4).
     */
    prescriptionId: z.string().uuid().optional(),
  });

  // Create the order: recompute authoritatively, reserve stock, create Razorpay order / place COD.
  app.post('/v1/checkout', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const parsed = checkoutBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid', details: parsed.error.flatten() });
    }
    const input = parsed.data;

    const rawIdemKey = req.headers['idempotency-key'];
    const idemKey = typeof rawIdemKey === 'string' && rawIdemKey.length <= 200 ? rawIdemKey : undefined;

    // Serviceability is a carrier round trip, resolving the buyer is a Supabase round trip, and
    // the order sequence is a DB round trip — none of the three depends on the cart, so they run
    // alongside loading and pricing it instead of queueing up behind it. Each is still awaited at
    // the point it was before, so the order the checks fire in (and the errors they return) is
    // unchanged; the only cost is that an early bail-out may leave one of them already in flight.
    const servicePromise = resolveServiceability(input.shippingAddress.pincode);
    // Stamping the order with the buyer is what makes it show up under Account → Orders,
    // so the profile row behind that FK has to exist before the insert.
    const authPromise = (async () => {
      const user = await getAuthUser(req);
      if (user) await ensureProfile(user);
      return user;
    })();
    const sequencePromise = ensureOrderSequence();
    // Attaching a handler keeps an early `return` from surfacing these as unhandled rejections;
    // the originals still reject for whoever awaits them below.
    servicePromise.catch(() => {});
    authPromise.catch(() => {});
    sequencePromise.catch(() => {});

    const cart = await loadAuthorizedCart(req, input.cartId);
    if (!cart) return reply.code(404).send({ error: 'cart not found' });

    // Replay check runs only after the cart is authorised, and the key is scoped to the cart, so
    // a stored response (it carries the buyer's email and phone) is only ever returned to the
    // cart's owner. It runs before the 'converted' check because a COD order converts the cart:
    // its retry must get the original order back, not a 409.
    const idemScope = `checkout:${cart.id}`;
    if (idemKey) {
      const [hit] = await db
        .select()
        .from(schema.idempotencyKeys)
        .where(
          and(
            eq(schema.idempotencyKeys.scope, idemScope),
            eq(schema.idempotencyKeys.key, idemKey),
            gt(schema.idempotencyKeys.createdAt, new Date(Date.now() - IDEMPOTENCY_TTL_MS)),
          ),
        )
        .limit(1);
      if (hit) {
        // Rebuilt from the order rather than replayed verbatim, so a retry after payment no
        // longer hands back a Razorpay block for an order that's already paid.
        const storedOrderId = (hit.response as { orderId?: unknown } | null)?.orderId;
        const [existing] =
          typeof storedOrderId === 'string'
            ? await db.select().from(schema.orders).where(eq(schema.orders.id, storedOrderId)).limit(1)
            : [];
        return reply.send(existing ? await buildCheckoutResponse(existing) : hit.response);
      }
    }

    // Stores that take orders from signed-in customers only (`checkout_sign_in`). After the replay above, so
    // a retry of an order already placed still gets that order back.
    if ((await isFeatureEnabled('checkout_sign_in')) && !(await authPromise)) {
      return reply.code(401).send({ error: 'sign_in_required' });
    }

    if (cart.status === 'converted') return reply.code(409).send({ error: 'cart already checked out' });

    const snap = await serializeCart(cart.id, {
      paymentMethod: input.paymentMethod,
      code: input.code ?? null,
      // Lets pricing drop a code this buyer has already used up (usage_limit_per_customer).
      // The authoritative check runs again inside the transaction below.
      customer: { customerId: cart.customerId, email: input.email },
    });
    if (!snap.lines.length) return reply.code(400).send({ error: 'cart is empty' });

    const oos = snap.lines.filter((l) => !l.inStock);
    if (oos.length) {
      return reply
        .code(409)
        .send({ error: 'out_of_stock', items: oos.map((l) => ({ variantId: l.variantId, title: l.productTitle })) });
    }

    /**
     * Prescription gate (store-operations §4). Off unless the store turns it on, and only read
     * when a line is prescription-only. Prescriptions belong to an account, so a guest is asked
     * to sign in. Checked here so a bad id is refused before stock is reserved or an order number
     * used; re-checked under a row lock inside the order transaction below.
     */
    const rxMode = await prescriptionModeFor(snap.lines);
    let rxBuyerId: string | null = null;
    if (rxMode !== 'off') {
      const items = snap.lines.filter((l) => l.rxRequired).map((l) => ({ variantId: l.variantId, title: l.productTitle }));
      const buyer = await authPromise;
      if (!buyer || !input.prescriptionId) {
        return reply.code(422).send({ error: 'prescription_required', mode: rxMode, signInRequired: !buyer, items });
      }
      const check = await checkPrescriptionForCheckout(db, {
        prescriptionId: input.prescriptionId,
        userId: buyer.id,
        mode: rxMode,
        cartId: cart.id,
      });
      if (!check.ok) {
        return reply.code(422).send({ error: 'prescription_invalid', mode: rxMode, reason: check.reason, items });
      }
      rxBuyerId = buyer.id;
    }

    const totals = snap.totals;
    // Carrier-backed serviceability, so we never take an order we can't actually ship (fails
    // open if Delhivery is unreachable — see lib/serviceability).
    const service = await servicePromise;
    if (!service.serviceable) {
      return reply.code(422).send({ error: 'pincode_not_serviceable' });
    }

    if (input.paymentMethod === 'cod') {
      if (!totals.config.codEnabled) return reply.code(422).send({ error: 'cod_disabled' });
      if (!service.cod) {
        // 'fallback' with COD off means the carrier is configured but did not answer: COD may well
        // be available at this pincode, so say "try again or pay online", not "never here".
        const error = service.source === 'fallback' ? 'cod_temporarily_unavailable' : 'cod_not_serviceable_at_pincode';
        return reply.code(422).send({ error });
      }
      if (totals.totalAmount < totals.config.codMinAmount) {
        return reply.code(422).send({ error: 'cod_under_minimum', minAmount: totals.config.codMinAmount });
      }
      if (totals.totalAmount > totals.config.codMaxAmount) {
        return reply.code(422).send({ error: 'cod_over_limit', maxAmount: totals.config.codMaxAmount });
      }
    } else if (!razorpayConfigured) {
      return reply.code(503).send({ error: 'prepaid_unavailable' });
    } else if (totals.totalAmount < RAZORPAY_MIN_AMOUNT) {
      // Razorpay refuses anything under ₹1.00, so this order is unchargeable. Catch it here
      // rather than at the gateway: by the time createOrder throws we've already reserved
      // stock and burned an order number, and the client only learns "payment gateway error".
      return reply.code(422).send({ error: 'below_minimum_order', minAmount: RAZORPAY_MIN_AMOUNT });
    }

    /**
     * Anti-RTO gate (Backend §9): a COD order isn't accepted on trust alone — the customer pays
     * a small advance online first, and only the remainder rides as cash with the courier.
     * Clamped to the order total so a low-value order can never owe negative cash on delivery.
     * `codAdvanceRequired` is false below Razorpay's own ₹1 floor — an admin who sets the advance
     * to ₹0 gets the old trust-only COD flow back, unchanged, rather than an unchargeable order.
     */
    const codAdvanceAmount =
      input.paymentMethod === 'cod' ? Math.min(totals.config.codAdvanceAmount, totals.totalAmount) : 0;
    const codAdvanceRequired = input.paymentMethod === 'cod' && codAdvanceAmount >= RAZORPAY_MIN_AMOUNT;
    if (codAdvanceRequired && !razorpayConfigured) {
      return reply.code(503).send({ error: 'cod_unavailable' });
    }

    const authUser = await authPromise;
    const customerId = authUser?.id ?? null;
    await sequencePromise;

    let orderId = '';
    let providerOrderId: string | null = null;
    // The WhatsApp box as a consent record with its own code, saved before the transaction (a failed insert inside
    // it would abort the checkout) and never stopping it. consent (Keva-owned, see CONSENT.md)
    let consentCode: string | null = null;
    try {
      consentCode = await recordConsent({
        phone: input.phone,
        source: 'checkout',
        updates: input.whatsappOptIn ?? true,
        userId: customerId ?? null,
        ...requestEvidence(req),
      });
    } catch (err) {
      req.log.warn({ err }, 'checkout consent not recorded');
    }
    try {
      await db.transaction(async (tx) => {
        // A previous attempt on this cart may still be sitting unpaid (modal dismissed, card
        // declined, tab closed). Void it and release its reserved stock before trying again —
        // otherwise retries would pile up zombie orders and leak committed inventory.
        const stale = await tx
          .select()
          .from(schema.orders)
          .where(and(eq(schema.orders.cartId, cart.id), eq(schema.orders.paymentStatus, 'pending')))
          // Locked, so the reservation-expiry job and this retry never both release one order.
          .for('update');
        for (const staleOrder of stale) {
          const staleItems = await tx
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, staleOrder.id))
            .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
          for (const it of staleItems) {
            if (it.variantId && heldUnits(it) > 0) {
              await releaseStock(tx, it.variantId, heldUnits(it), {
                referenceType: 'order',
                referenceId: staleOrder.id,
                orderItemId: it.id,
                note: 'Checkout retried',
              });
            }
          }
          await tx
            .update(schema.orders)
            .set({ status: 'cancelled', paymentStatus: 'voided', cancelledAt: new Date(), updatedAt: new Date() })
            .where(eq(schema.orders.id, staleOrder.id));
          await tx
            .update(schema.payments)
            .set({ status: 'failed' })
            .where(eq(schema.payments.orderId, staleOrder.id));
        }

        // Variant order: the same lock order as the expiry job and payment confirmation, so two
        // checkouts (or a checkout and the job) sharing variants cannot deadlock.
        const byVariant = [...snap.lines].sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));
        for (const l of byVariant) {
          // The order does not exist yet, so the reservation is filed against the cart.
          const ok = await reserveStock(tx, l.variantId, l.quantity, { referenceType: 'cart', referenceId: cart.id });
          if (!ok) throw new OutOfStockError(l.variantId);
        }
        const orderNumber = await nextOrderNumber(tx);
        const [order] = await tx
          .insert(schema.orders)
          .values({
            orderNumber,
            cartId: cart.id,
            customerId: customerId ?? null,
            email: input.email,
            phone: input.phone,
            paymentMethod: input.paymentMethod,
            paymentStatus:
              input.paymentMethod === 'cod' && !codAdvanceRequired ? 'cod_pending' : 'pending',
            subtotalAmount: totals.subtotalAmount,
            discountAmount: totals.discountAmount,
            shippingAmount: totals.shippingAmount,
            taxAmount: totals.taxAmount,
            totalAmount: totals.totalAmount,
            // The advance is charged online, so only the remainder is left for the courier to
            // collect — this is what Delhivery's cod_amount field ends up carrying (lib/delhivery.ts).
            codAmount:
              input.paymentMethod === 'cod'
                ? totals.totalAmount - (codAdvanceRequired ? codAdvanceAmount : 0)
                : totals.codAmount,
            shippingAddress: input.shippingAddress,
            billingAddress: input.billingAddress ?? null,
            fbp: input.fbp ?? null,
            fbc: input.fbc ?? null,
            whatsappOptIn: input.whatsappOptIn ?? true,
            consentCode,
            placedAt: input.paymentMethod === 'cod' && !codAdvanceRequired ? new Date() : null,
          })
          .returning();
        if (!order) throw new Error('order insert failed');
        orderId = order.id;

        // Prescription gate, re-checked with the row locked (any stale attempt on this cart is
        // voided above, which frees a pending prescription it held), then attached: a pending
        // prescription holds this order from fulfilment until staff approve it.
        if (rxMode !== 'off' && rxBuyerId && input.prescriptionId) {
          const rx = await checkPrescriptionForCheckout(tx, {
            prescriptionId: input.prescriptionId,
            userId: rxBuyerId,
            mode: rxMode,
            cartId: cart.id,
            lock: true,
          });
          if (!rx.ok) throw new PrescriptionInvalidError(rx.reason);
          await tx
            .update(schema.prescriptions)
            .set({ orderId: order.id })
            .where(eq(schema.prescriptions.id, input.prescriptionId));
          // The order's own prescription: its fulfilment hold follows this column, not
          // prescriptions.order_id (which moves on when an approved one is reused). Set after the
          // locked re-check, so the foreign key never holds the row before FOR UPDATE takes it.
          await tx
            .update(schema.orders)
            .set({ prescriptionId: input.prescriptionId })
            .where(eq(schema.orders.id, order.id));
        }

        /**
         * Discount limits, checked authoritatively now that we hold a transaction (pricing's
         * view is cached). A no-advance COD order commits right here, so its use is counted now
         * and rolled back with the order if the limit is already spent. Everything else only
         * commits when its payment lands (confirmOrderPaid counts it then); here we just refuse
         * to send the customer to pay with a code that can no longer be honoured.
         */
        const appliedDiscountId = totals.appliedDiscounts[0]?.id;
        if (appliedDiscountId) {
          const redemptionCustomer = { customerId, email: input.email };
          const limit =
            input.paymentMethod === 'cod' && !codAdvanceRequired
              ? await redeemDiscount(
                  tx,
                  { discountId: appliedDiscountId, orderId: order.id, ...redemptionCustomer },
                  { enforce: true },
                )
              : await checkDiscountAvailable(tx, appliedDiscountId, redemptionCustomer);
          if (limit) throw new DiscountUnavailableError(limit);
        }

        await tx.insert(schema.orderItems).values(
          snap.lines.map((l, i) => ({
            orderId: order.id,
            variantId: l.variantId,
            productTitle: l.productTitle,
            variantTitle: l.variantTitle,
            sku: l.sku,
            quantity: l.quantity,
            unitPriceAmount: l.unitPriceAmount,
            totalAmount: l.lineTotal,
            imageUrl: l.imagePath,
            // Tax snapshot (BR-02), from the same quote that set the order total; never recalculated.
            hsnCode: l.hsnCode,
            taxRateBps: totals.lineTaxes[i]!.taxRateBps,
            taxAmount: totals.lineTaxes[i]!.taxAmount,
            discountAmount: totals.lineTaxes[i]!.discountAmount,
          })),
        );

        if (input.paymentMethod === 'prepaid' || codAdvanceRequired) {
          const created = await razorpay.createOrder({
            amount: codAdvanceRequired ? codAdvanceAmount : totals.totalAmount,
            currency: 'INR',
            receipt: orderNumber,
            notes: { orderId: order.id },
          });
          providerOrderId = created.providerOrderId;
        }
        await tx.insert(schema.payments).values({
          orderId: order.id,
          provider: 'razorpay',
          providerOrderId,
          amount: codAdvanceRequired ? codAdvanceAmount : totals.totalAmount,
          status: 'created',
        });

        if (totals.appliedDiscounts.length) {
          await tx.insert(schema.orderEvents).values({
            orderId: order.id,
            type: 'discount_applied',
            message: totals.appliedDiscounts.map((d) => d.code ?? d.title).join(', '),
            actor: 'system',
            data: totals.appliedDiscounts,
          });
        }
        await tx.insert(schema.orderEvents).values({
          orderId: order.id,
          type: 'placed',
          message:
            input.paymentMethod === 'cod'
              ? codAdvanceRequired
                ? 'Order created, awaiting COD advance payment'
                : 'COD order placed'
              : 'Order created, awaiting payment',
          actor: 'customer',
        });

        // A COD order with no advance to collect is placed synchronously with no external
        // payment step to abandon, so convert the cart now. Everything else — prepaid, and COD
        // with an advance still outstanding — stays 'active' until confirmOrderPaid() sees the
        // Razorpay payment succeed, otherwise a dismissed modal would permanently lock the cart
        // out of retrying.
        if (input.paymentMethod === 'cod' && !codAdvanceRequired) {
          await tx
            .update(schema.carts)
            .set({ status: 'converted', updatedAt: new Date() })
            .where(eq(schema.carts.id, cart.id));
        }
      });
    } catch (err) {
      if (err instanceof OutOfStockError) return reply.code(409).send({ error: 'out_of_stock' });
      if (err instanceof DiscountUnavailableError) {
        return reply.code(409).send({ error: 'discount_unavailable', reason: err.reason });
      }
      if (err instanceof PrescriptionInvalidError) {
        return reply.code(422).send({ error: 'prescription_invalid', mode: rxMode, reason: err.reason });
      }
      req.log.error(err);
      const message = err instanceof Error ? err.message : 'checkout_failed';
      // A Razorpay failure shouldn't look like a server bug to the client.
      if (message.startsWith('razorpay')) return reply.code(502).send({ error: 'payment_gateway_error' });
      return reply.code(500).send({ error: 'checkout_failed' });
    }

    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1);
    // A ticked WhatsApp box is consent again: it lifts an earlier STOP for this number (see CONSENT.md).
    await honourFormConsent(input.phone, input.whatsappOptIn ?? true);

    // File the address (and any contact detail we didn't have) onto the customer's profile, so
    // Account → Saved addresses fills itself and the next checkout isn't retyped from scratch.
    // After the transaction and swallowed on failure: the order is already placed, and an
    // address-book write is never worth turning a successful checkout into an error.
    if (customerId) {
      try {
        await rememberCheckoutAddress(customerId, input.shippingAddress);
        await backfillProfileContact(customerId, {
          fullName: input.shippingAddress.name,
          phone: input.phone,
          email: input.email,
        });
      } catch (err) {
        req.log.error({ err, orderId }, 'failed to save checkout address to profile');
      }
    }

    // A no-advance COD order is confirmed the moment it's placed — there's no payment step to
    // wait on, so the confirmation goes out now. Everything else (prepaid, and COD with an
    // advance still outstanding) waits for confirmOrderPaid so we never mail a customer about an
    // order they abandoned at the Razorpay modal.
    if (order && order.paymentMethod === 'cod' && order.paymentStatus === 'cod_pending') {
      void sendOrderConfirmation(order.id, {
        info: (msg) => req.log.info(msg),
        error: (e) => req.log.error(e),
      }).catch((e) => req.log.error(e));
      // COD gets the confirm-with-buttons template instead of a plain confirmation: the tap is
      // what cuts RTO, and two messages back to back reads as spam.
      notifyOrderEventDetached(order.id, 'cod_confirm', req.log);
      /**
       * A COD order is a conversion the moment it is placed — there is no payment step to wait
       * on — and it is reported here rather than in confirmOrderPaid, which a COD order only
       * reaches much later when the courier collects. Waiting for that would report the sale
       * days after the click that caused it, long past the attribution window Meta optimises in.
       *
       * Unlike the prepaid path, this request came from the customer's own browser, so its IP
       * and user-agent really are theirs and are worth sending. `req.ip` is not: Fastify is
       * constructed without `trustProxy`, so it reports Render's load balancer. Take the first
       * hop of X-Forwarded-For instead — the client as the edge saw it.
       */
      const forwarded = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
      sendPurchaseEventDetached(
        order.id,
        {
          ip: forwarded ?? null,
          userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
          // No sourceUrl here on purpose — the referer at this point is the checkout page, not
          // the confirmation screen the order actually belongs to. sendPurchaseEvent falls back
          // to the order's own confirmation URL, which is the truthful one.
        },
        req.log,
      );
    }

    const response = await buildCheckoutResponse(
      order!,
      providerOrderId,
      codAdvanceRequired ? codAdvanceAmount : input.paymentMethod === 'prepaid' ? totals.totalAmount : null,
    );

    if (idemKey) {
      // Best-effort: the order is placed either way, and a failed write only means a retry with
      // this key re-runs checkout (which voids this attempt if it's still unpaid). An expired row
      // for the same key is overwritten; a live one is left alone.
      try {
        await db
          .insert(schema.idempotencyKeys)
          .values({ scope: idemScope, key: idemKey, response })
          .onConflictDoUpdate({
            target: [schema.idempotencyKeys.scope, schema.idempotencyKeys.key],
            set: { response, createdAt: new Date() },
            setWhere: lt(schema.idempotencyKeys.createdAt, new Date(Date.now() - IDEMPOTENCY_TTL_MS)),
          });
      } catch (err) {
        req.log.error({ err, orderId }, 'failed to store idempotency key');
      }
    }

    return reply.code(201).send(response);
  });

  /**
   * Client-side confirmation from the Razorpay Checkout handler (the webhook is the backup).
   *
   * The handler's signature only proves that razorpayPaymentId was made against razorpayOrderId.
   * It says nothing about which of *our* orders that is, or whether the money was captured, so
   * both are checked before anything is marked paid: the Razorpay order id must be the one on
   * this order's payment row, and Razorpay itself must report the payment captured, against that
   * Razorpay order, for exactly the amount and currency we asked for. The amount is the payment
   * row's — the full total for prepaid, only the advance for a COD order gated behind one.
   */
  app.post('/v1/checkout/verify', async (req, reply) => {
    const body = z
      .object({
        orderId: z.string().uuid(),
        razorpayOrderId: z.string().min(1).max(64),
        razorpayPaymentId: z.string().min(1).max(64),
        razorpaySignature: z.string().min(1).max(256),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!razorpayConfigured) return reply.code(503).send({ error: 'prepaid_unavailable' });
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body.data;

    if (!verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
      return reply.code(400).send({ error: 'invalid_signature' });
    }

    const [pay] = await db
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.orderId, orderId), eq(schema.payments.providerOrderId, razorpayOrderId)))
      .limit(1);
    if (!pay) return reply.code(400).send({ error: 'order_mismatch' });

    let gateway;
    try {
      gateway = await fetchPayment(razorpayPaymentId);
    } catch (err) {
      req.log.error(err);
      // Not the customer's fault, and the webhook will still confirm a real payment.
      return reply.code(502).send({ error: 'payment_gateway_error' });
    }
    if (gateway.order_id !== razorpayOrderId) {
      return reply.code(400).send({ error: 'payment_order_mismatch' });
    }
    if (gateway.amount !== pay.amount) return reply.code(400).send({ error: 'amount_mismatch' });
    if ((gateway.currency ?? '').toUpperCase() !== pay.currency.toUpperCase()) {
      return reply.code(400).send({ error: 'currency_mismatch' });
    }
    // Authorised but not yet auto-captured: not paid yet, and not an error either. The
    // payment.captured webhook confirms the order once Razorpay captures it.
    if (gateway.status === 'authorized') return reply.code(202).send({ status: 'pending' });
    if (gateway.status !== 'captured') {
      return reply.code(400).send({ error: 'payment_not_captured', status: gateway.status });
    }

    const result = await confirmOrderPaid(orderId, {
      providerOrderId: razorpayOrderId,
      providerPaymentId: razorpayPaymentId,
      amount: gateway.amount,
      currency: gateway.currency,
      method: gateway.method ?? 'razorpay',
      log: { info: (msg) => req.log.info(msg), error: (e) => req.log.error(e) },
    });
    if (result === 'mismatch') return reply.code(400).send({ error: 'payment_mismatch' });
    return { status: result };
  });
}
