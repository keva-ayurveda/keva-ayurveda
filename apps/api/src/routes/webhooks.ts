import { capturePaymentFailed, captureApiError } from '../lib/posthog';
import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { razorpay } from '../lib/razorpay';
import { confirmOrderPaid } from '../lib/orders';
import { confirmYogaPayment, markYogaPaymentFailed } from '../lib/yoga-payments'; // yoga (client module, see YOGA.md)
import { confirmConsultationPayment, markConsultationPaymentFailed, markConsultationRefunded } from '../lib/consultation-payments'; // consultation (client module, see CONSULTATION.md)
import { whatsappAppSecret } from '../lib/whatsapp';
import {
  OPT_IN_KEYWORDS,
  OPT_OUT_KEYWORDS,
  applyOptIn,
  applyOptOut,
  applyStatusCallback,
  recordCodResponse,
  resolveOrderFromMessageContext,
} from '../lib/notifications';
import { applyOtpDeliveryStatus } from '../lib/otp-channel';
import { isFeatureEnabled } from '../lib/feature-flags';
import { maskId, safeError, type InboundMessage } from '../lib/whatsapp-bot/inbound';
import { advanceOutboxOnStatus, sendNextOutbox } from '../lib/whatsapp-bot/outbox';
import { processInbound, recordInbound } from '../lib/whatsapp-bot/process';
import {
  awbFromShippingWebhook,
  shippingWebhookToken,
  syncByWaybill,
  webhookTokenMatches,
} from '../lib/shipping-webhook';
import { recordWhatsappConsent } from '../lib/consent'; // consent (Keva-owned, see CONSENT.md)

/* eslint-disable @typescript-eslint/no-explicit-any */
function rawBodyOf(req: FastifyRequest): string | undefined {
  return (req as any).rawBody;
}

/** "919876543210" → "********3210". Enough to correlate log lines, not enough to contact anyone. */
function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length <= 4 ? '****' : `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

type Db = NonNullable<typeof db>;

/**
 * Apply one refund.* event to the one refund row it is about. Matched by Razorpay's refund id;
 * a refund issued while the gateway call errored has no id stored yet, so failing that the
 * oldest un-linked pending row on the order for the same amount is claimed (one row, never all).
 * The order's payment_status is then recomputed from every processed refund, the same way
 * issueRefund does, rather than from this one refund's amount.
 */
async function applyRefundEvent(database: Db, event: string, refundEntity: any): Promise<void> {
  const providerRefundId: string | undefined = refundEntity?.id;
  const providerPaymentId: string | undefined = refundEntity?.payment_id;
  if (!providerRefundId || !providerPaymentId) return;

  const [pay] = await database
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.providerPaymentId, providerPaymentId))
    .limit(1);
  if (!pay) return;

  let [row] = await database
    .select()
    .from(schema.refunds)
    .where(eq(schema.refunds.providerRefundId, providerRefundId))
    .limit(1);
  if (!row) {
    [row] = await database
      .select()
      .from(schema.refunds)
      .where(
        and(
          eq(schema.refunds.orderId, pay.orderId),
          eq(schema.refunds.status, 'pending'),
          isNull(schema.refunds.providerRefundId),
          eq(schema.refunds.amount, Number(refundEntity?.amount ?? -1)),
        ),
      )
      .orderBy(schema.refunds.createdAt)
      .limit(1);
  }
  // A refund made from the Razorpay dashboard has no row here; nothing to reconcile against.
  if (!row) return;

  const status =
    event === 'refund.processed' ? 'processed' : event === 'refund.failed' ? 'failed' : row.status;
  await database
    .update(schema.refunds)
    .set({ status, providerRefundId })
    .where(eq(schema.refunds.id, row.id));

  const [order] = await database.select().from(schema.orders).where(eq(schema.orders.id, pay.orderId)).limit(1);
  if (!order) return;
  const [sum] = await database
    .select({ total: sql<number>`coalesce(sum(${schema.refunds.amount}), 0)::int` })
    .from(schema.refunds)
    .where(and(eq(schema.refunds.orderId, order.id), eq(schema.refunds.status, 'processed')));
  const refunded = Number(sum?.total ?? 0);
  if (refunded <= 0) return;
  await database
    .update(schema.orders)
    .set({
      paymentStatus: refunded >= order.totalAmount ? 'refunded' : 'partially_refunded',
      updatedAt: new Date(),
    })
    .where(eq(schema.orders.id, order.id));
}

/** Razorpay webhook (Backend §12): HMAC-verified, idempotent via webhook_events(provider,event_id). */
export async function webhookRoutes(app: FastifyInstance) {
  app.post('/webhooks/razorpay', async (req, reply) => {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const raw = rawBodyOf(req);
    if (!signature || !raw) return reply.code(400).send({ error: 'missing signature' });
    if (!razorpay.verifyWebhookSignature(raw, signature)) {
      return reply.code(400).send({ error: 'invalid signature' });
    }
    if (!db) return reply.code(503).send({ error: 'database not configured' });

    const payload = req.body as any;
    const event: string = payload?.event ?? 'unknown';
    // Keyed on what Razorpay signed: event type + entity id. The x-razorpay-event-id header is outside
    // the signature, so a replayed body with a new header would pass as a new event. The type is part of
    // the key because refund.created and refund.processed share a refund id (as payment.authorized and
    // payment.captured share a payment id).
    const entityId: string | undefined =
      payload?.payload?.refund?.entity?.id ??
      payload?.payload?.payment?.entity?.id ??
      payload?.payload?.order?.entity?.id;
    const eventId =
      entityId
        ? `${event}:${entityId}`
        : `${event}:${crypto.createHash('sha256').update(raw).digest('hex')}`;
    const eventWhere = and(eq(schema.webhookEvents.provider, 'razorpay'), eq(schema.webhookEvents.eventId, eventId));

    // Idempotency via the unique (provider,event_id). A row that exists is a duplicate unless
    // its earlier attempt failed: then this retry claims it (atomically — only one concurrent
    // retry wins the UPDATE) and processing runs again.
    const inserted = await db
      .insert(schema.webhookEvents)
      .values({ provider: 'razorpay', eventId, type: event, payload, status: 'received' })
      .onConflictDoNothing()
      .returning({ id: schema.webhookEvents.id });
    if (!inserted.length) {
      const reclaimed = await db
        .update(schema.webhookEvents)
        .set({ status: 'received', payload })
        .where(and(eventWhere, eq(schema.webhookEvents.status, 'failed')))
        .returning({ id: schema.webhookEvents.id });
      if (!reclaimed.length) return reply.send({ status: 'duplicate' });
    }

    try {
      if (event === 'payment.captured' || event === 'order.paid') {
        const paymentEntity = payload?.payload?.payment?.entity;
        const providerOrderId = paymentEntity?.order_id ?? payload?.payload?.order?.entity?.id;
        if (providerOrderId) {
          const [pay] = await db
            .select()
            .from(schema.payments)
            .where(eq(schema.payments.providerOrderId, providerOrderId))
            .limit(1);
          if (pay) {
            const result = await confirmOrderPaid(pay.orderId, {
              providerOrderId,
              providerPaymentId: paymentEntity?.id,
              amount: typeof paymentEntity?.amount === 'number' ? paymentEntity.amount : undefined,
              currency: paymentEntity?.currency,
              method: paymentEntity?.method,
              raw: payload,
              log: { info: (msg) => req.log.info(msg), error: (e) => req.log.error(e) },
            });
            if (result === 'mismatch') {
              // Signed by Razorpay, so not forged — but not for the amount we asked. Never
              // auto-confirm it; leave it for a human rather than retrying forever.
              req.log.error({ orderId: pay.orderId, providerOrderId, event }, 'razorpay payment does not match order');
            }
          } else {
            // yoga (client module, see YOGA.md)
            const yoga = await confirmYogaPayment(providerOrderId, {
              providerPaymentId: paymentEntity?.id,
              amount: typeof paymentEntity?.amount === 'number' ? paymentEntity.amount : undefined,
              currency: paymentEntity?.currency,
              log: { info: (msg) => req.log.info(msg), error: (e) => req.log.error(e) },
            });
            if (yoga === 'mismatch') req.log.error({ providerOrderId, event }, 'razorpay payment does not match yoga payment');
            // consultation (client module, see CONSULTATION.md): its own statement; an order id is in at most one table
            const consult = await confirmConsultationPayment(providerOrderId, {
              providerPaymentId: paymentEntity?.id,
              amount: typeof paymentEntity?.amount === 'number' ? paymentEntity.amount : undefined,
              currency: paymentEntity?.currency,
              log: req.log,
            });
            if (consult === 'mismatch') req.log.error({ providerOrderId, event }, 'razorpay payment does not match consultation payment');
          }
        }
      } else if (event === 'payment.failed') {
        const failedEntity = payload?.payload?.payment?.entity;
        const providerOrderId = failedEntity?.order_id;
        if (providerOrderId) {
          await db
            .update(schema.payments)
            .set({ status: 'failed' })
            // Events can arrive out of order, and a shopper can fail once and then pay: a late failure
            // must never overwrite a captured or refunded payment.
            .where(
              and(
                eq(schema.payments.providerOrderId, providerOrderId),
                inArray(schema.payments.status, ['created', 'authorized']),
              ),
            );
          // yoga (client module, see YOGA.md): never let it fail the shop event
          await markYogaPaymentFailed(providerOrderId).catch((e) => req.log.error(e));
          await markConsultationPaymentFailed(providerOrderId).catch((e) => req.log.error(e)); // consultation (client module, see CONSULTATION.md)
          // Razorpay's own reason for the decline, so a spike can be traced to one cause
          // (bank down, UPI timeout, card declined) without opening the dashboard.
          void capturePaymentFailed(
            providerOrderId,
            {
              code: failedEntity?.error_code,
              description: failedEntity?.error_description,
              source: failedEntity?.error_source,
              step: failedEntity?.error_step,
              reason: failedEntity?.error_reason,
              method: failedEntity?.method,
            },
            { info: (m) => req.log.info(m), error: (e) => req.log.error(e) },
          );
        }
      } else if (event === 'refund.processed' || event === 'refund.created' || event === 'refund.failed') {
        await applyRefundEvent(db, event, payload?.payload?.refund?.entity);
        if (event === 'refund.processed') await markConsultationRefunded(String(payload?.payload?.refund?.entity?.payment_id ?? ''), payload?.payload?.refund?.entity?.amount, req.log).catch((e) => req.log.error(e)); // consultation (client module, see CONSULTATION.md)
      }

      await db
        .update(schema.webhookEvents)
        .set({ status: 'processed', processedAt: new Date() })
        .where(eventWhere);
    } catch (err) {
      req.log.error(err);
      captureApiError({ route: 'webhooks/razorpay', method: 'POST', status: 500, kind: `webhook_${event}` });
      // Marked failed so the retry below reclaims it instead of being dropped as a duplicate.
      await db
        .update(schema.webhookEvents)
        .set({ status: 'failed' })
        .where(eventWhere)
        .catch((e) => req.log.error(e));
      // 5xx so Razorpay retries (with backoff, for up to 24h). Acking a failure would lose the
      // event for good — a paid order left pending, a refund never reconciled.
      return reply.code(500).send({ status: 'error' });
    }
    return reply.send({ status: 'ok' });
  });
}

/**
 * WhatsApp Cloud API webhook (Meta app → WhatsApp → Configuration → Webhooks).
 *
 * Two verbs, two jobs:
 *   GET  — Meta's subscription handshake. Echo hub.challenge when hub.verify_token matches.
 *   POST — delivery receipts (sent/delivered/read/failed) and inbound customer messages.
 *
 * Meta retries any non-2xx for up to 7 days and will disable a persistently failing subscription,
 * so this always acks 200 once the signature is valid and does its work best-effort.
 */
export async function whatsappWebhookRoutes(app: FastifyInstance) {
  app.get<{
    Querystring: { 'hub.mode'?: string; 'hub.verify_token'?: string; 'hub.challenge'?: string };
  }>('/webhooks/whatsapp', async (req, reply) => {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (!verifyToken) return reply.code(503).send({ error: 'whatsapp_verify_token_not_configured' });
    if (mode !== 'subscribe' || token !== verifyToken) return reply.code(403).send({ error: 'forbidden' });
    // Meta expects the raw challenge string back, not JSON.
    return reply.type('text/plain').send(challenge ?? '');
  });

  // Exempt from the global per-IP limit: every delivery receipt and customer message comes from
  // Meta's few servers, so a busy hour would otherwise be throttled. The HMAC check guards it.
  app.post('/webhooks/whatsapp', { config: { rateLimit: false } }, async (req, reply) => {
    const raw = rawBodyOf(req);
    const signature = req.headers['x-hub-signature-256'] as string | undefined;

    // Unauthenticated writes to a public endpoint would let anyone forge delivery receipts or
    // opt a customer out, so an unverifiable request is rejected rather than best-effort handled.
    if (!whatsappAppSecret) return reply.code(503).send({ error: 'whatsapp_app_secret_not_configured' });
    if (!signature || !raw) return reply.code(400).send({ error: 'missing signature' });

    const expected = `sha256=${crypto.createHmac('sha256', whatsappAppSecret).update(raw).digest('hex')}`;
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return reply.code(401).send({ error: 'invalid signature' });
    }

    const payload = req.body as any;
    // Bot work runs after Meta has its 200: events to process, and customers whose next queued
    // reply may go now that the previous one was delivered.
    const toProcess: string[] = [];
    const toAdvance = new Set<string>();
    let botOn: boolean | undefined;
    const botEnabled = async () => (botOn ??= await isFeatureEnabled('whatsapp_bot').catch(() => false));
    try {
      for (const entry of payload?.entry ?? []) {
        for (const change of entry?.changes ?? []) {
          const value = change?.value;
          if (!value) continue;

          // Delivery receipts for messages we sent.
          for (const status of value.statuses ?? []) {
            const err = status.errors?.[0];
            const errorCode = err?.code != null ? String(err.code) : undefined;
            await applyStatusCallback(status.id, status.status, {
              errorCode,
              errorMessage: err ? `${err.title ?? ''} ${err.message ?? ''}`.trim() : undefined,
            });
            // A sign-in code that failed because the number isn't on WhatsApp: send that phone's
            // next code by SMS.
            if (await applyOtpDeliveryStatus(status.id, status.status, errorCode)) {
              req.log.info({ errorCode }, 'whatsapp sign-in code failed; next code goes by SMS');
            }
            // A bot reply delivered (or failed): that customer's next queued reply may go.
            if (await botEnabled()) {
              try {
                const userId = await advanceOutboxOnStatus(status.id, status.status);
                if (userId) toAdvance.add(userId);
              } catch (e) {
                req.log.error({ err: safeError(e) }, 'whatsapp bot: outbox receipt not applied');
              }
            }
          }

          // Inbound customer messages — replies, and quick-reply button taps.
          for (const message of value.messages ?? []) {
            // Can be missing for customers who hide their number; the bot keys on the BSUID.
            const from: string | undefined = message.from;
            const text: string =
              message.text?.body ??
              message.button?.text ??
              message.interactive?.button_reply?.title ??
              message.interactive?.list_reply?.title ??
              '';
            const normalized = text.trim().toLowerCase();

            // STOP words never reach the bot. Opt-out is by phone, so without one there is nothing to apply.
            if (OPT_OUT_KEYWORDS.includes(normalized)) {
              if (from) {
                const applied = await applyOptOut(from);
                // and a consent record with its own code (consent, Keva-owned, see CONSENT.md)
                await recordWhatsappConsent(from, 'stop');
                req.log.info({ from: maskPhone(from), applied }, 'whatsapp opt-out received');
              } else {
                req.log.info({ user: maskId(message.from_user_id) }, 'whatsapp opt-out without a phone; nothing to apply');
              }
              continue;
            }

            // START undoes a STOP for this phone (guest or account). Like STOP it never reaches the bot,
            // so a flow's reset keywords can't include these words.
            if (OPT_IN_KEYWORDS.includes(normalized)) {
              if (from) {
                const applied = await applyOptIn(from);
                await recordWhatsappConsent(from, 'start');
                req.log.info({ from: maskPhone(from), applied }, 'whatsapp opt-in received');
              } else {
                req.log.info({ user: maskId(message.from_user_id) }, 'whatsapp opt-in without a phone; nothing to apply');
              }
              continue;
            }

            // COD confirm/cancel taps. context.id is the wamid of the template being answered,
            // which is how we get from a button press back to the specific order.
            const contextId: string | undefined = message.context?.id;
            if (from && contextId && (normalized === 'confirm order' || normalized === 'cancel order')) {
              const orderId = await resolveOrderFromMessageContext(contextId);
              if (orderId) {
                await recordCodResponse(
                  orderId,
                  normalized === 'confirm order' ? 'confirmed' : 'cancel_requested',
                );
                req.log.info({ from: maskPhone(from), orderId, decision: normalized }, 'whatsapp COD response');
                continue;
              }
            }

            // The menu bot: record (deduplicated on the wamid) now, process after the 200. A template
            // quick-reply tap the COD branch did not take arrives here too, as a reset to the start.
            if (await botEnabled()) {
              const eventRowId = await recordInbound(message as InboundMessage, value.contacts);
              if (eventRowId) toProcess.push(eventRowId);
              else {
                req.log.info(
                  { user: maskId(message.from_user_id ?? from), type: message.type },
                  'whatsapp bot: duplicate message skipped',
                );
              }
              continue;
            }

            if (!from) continue;
            // Everything else is a human reply. Logged for now; a staff inbox is the next step.
            // Never the text itself: customers write about their orders and their health, and
            // logs are neither access-controlled nor retention-limited like the database.
            req.log.info(
              { from: maskPhone(from), textLength: text.length, type: message.type },
              'whatsapp inbound message',
            );
          }
        }
      }
    } catch (err) {
      req.log.error(err);
      // Still ack — Meta would otherwise retry for days over a transient DB blip.
    }
    reply.send({ status: 'ok' });

    if (toProcess.length || toAdvance.size) {
      const log = req.log;
      setImmediate(() => {
        void (async () => {
          // In arrival order, one at a time: one customer's messages must reach the runner in sequence.
          for (const id of toProcess) {
            await processInbound(id, log).catch((e) =>
              log.error({ event: id, err: safeError(e) }, 'whatsapp bot: message left for the retry job'),
            );
          }
          for (const userId of toAdvance) {
            await sendNextOutbox(userId, log).catch((e) =>
              log.error({ user: maskId(userId), err: safeError(e) }, 'whatsapp bot: reply left queued for the job'),
            );
          }
        })();
      });
    }
    return reply;
  });
}

/**
 * Carrier tracking push (Shiprocket). Authenticated by the `x-api-key` token set in the carrier
 * panel (SHIPPING_WEBHOOK_TOKEN). The body only identifies the parcel; the status is re-read from
 * the carrier's API (lib/shipping-webhook.ts), so the poller stays the fallback and both share
 * the same monotonic rules. Answers 200 straight away and syncs in the background, because the
 * carrier expects a fast 200 and the sync makes an outbound API call.
 */
export async function shippingWebhookRoutes(app: FastifyInstance) {
  // Exempt from the per-IP limit: every push comes from the carrier's few servers. The token guards it.
  app.post('/webhooks/shipping', { config: { rateLimit: false } }, async (req, reply) => {
    if (!shippingWebhookToken) return reply.code(503).send({ error: 'shipping_webhook_token_not_configured' });
    if (!webhookTokenMatches(shippingWebhookToken, req.headers['x-api-key'])) {
      return reply.code(401).send({ error: 'unauthorized' });
    }

    const awb = awbFromShippingWebhook(req.body);
    // The panel's "test" call and unrelated events carry no AWB: acknowledge and do nothing.
    if (!awb) return reply.send({ ok: true });

    void syncByWaybill(awb)
      .then((out) => {
        if (out.kind === 'unknown_awb') {
          req.log.info({ awb: maskId(awb) }, 'shipping webhook: AWB not booked by this store');
        } else if (out.result.outcome === 'updated') {
          req.log.info({ awb: maskId(awb), kind: out.kind, status: out.result.deliveryStatus }, 'shipping webhook: synced');
        }
      })
      .catch((err: unknown) => {
        req.log.error({ awb: maskId(awb), err: safeError(err) }, 'shipping webhook: sync failed');
        captureApiError({ route: 'webhooks/shipping', method: 'POST', status: 500, kind: 'shipping_sync' });
      });
    return reply.send({ ok: true });
  });
}
