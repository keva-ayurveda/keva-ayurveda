import { capturePaymentFailed, captureApiError } from '../lib/posthog';
import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { razorpay } from '../lib/razorpay';
import { confirmOrderPaid } from '../lib/orders';
import { whatsappAppSecret } from '../lib/whatsapp';
import {
  OPT_OUT_KEYWORDS,
  applyOptOut,
  applyStatusCallback,
  recordCodResponse,
  resolveOrderFromMessageContext,
} from '../lib/notifications';

/* eslint-disable @typescript-eslint/no-explicit-any */
function rawBodyOf(req: FastifyRequest): string | undefined {
  return (req as any).rawBody;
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
    const eventId =
      (req.headers['x-razorpay-event-id'] as string | undefined) ??
      payload?.payload?.payment?.entity?.id ??
      payload?.payload?.refund?.entity?.id ??
      raw.slice(0, 64);

    // Idempotency: the unique (provider,event_id) violation means we've already processed this.
    try {
      await db.insert(schema.webhookEvents).values({
        provider: 'razorpay',
        eventId,
        type: event,
        payload,
        status: 'received',
      });
    } catch {
      return reply.send({ status: 'duplicate' });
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
            await confirmOrderPaid(pay.orderId, {
              providerPaymentId: paymentEntity?.id,
              method: paymentEntity?.method,
              raw: payload,
              log: { info: (msg) => req.log.info(msg), error: (e) => req.log.error(e) },
            });
          }
        }
      } else if (event === 'payment.failed') {
        const failedEntity = payload?.payload?.payment?.entity;
        const providerOrderId = failedEntity?.order_id;
        if (providerOrderId) {
          await db
            .update(schema.payments)
            .set({ status: 'failed' })
            .where(eq(schema.payments.providerOrderId, providerOrderId));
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
      } else if (event === 'refund.processed' || event === 'refund.created') {
        const refundEntity = payload?.payload?.refund?.entity;
        const providerPaymentId = refundEntity?.payment_id;
        if (providerPaymentId) {
          const [pay] = await db
            .select()
            .from(schema.payments)
            .where(eq(schema.payments.providerPaymentId, providerPaymentId))
            .limit(1);
          if (pay) {
            const refunded = refundEntity?.amount ?? 0;
            const fully = refunded >= pay.amount;
            await db
              .update(schema.orders)
              .set({ paymentStatus: fully ? 'refunded' : 'partially_refunded', updatedAt: new Date() })
              .where(eq(schema.orders.id, pay.orderId));
            await db
              .update(schema.refunds)
              .set({ status: 'processed', providerRefundId: refundEntity?.id })
              .where(and(eq(schema.refunds.orderId, pay.orderId), eq(schema.refunds.status, 'pending')));
          }
        }
      }

      await db
        .update(schema.webhookEvents)
        .set({ status: 'processed', processedAt: new Date() })
        .where(and(eq(schema.webhookEvents.provider, 'razorpay'), eq(schema.webhookEvents.eventId, eventId)));
    } catch (err) {
      req.log.error(err);
      captureApiError({ route: 'webhooks/razorpay', method: 'POST', status: 500, kind: `webhook_${event}`, message: (err as Error)?.message });
      await db
        .update(schema.webhookEvents)
        .set({ status: 'failed' })
        .where(and(eq(schema.webhookEvents.provider, 'razorpay'), eq(schema.webhookEvents.eventId, eventId)));
      // 200 anyway so Razorpay doesn't hammer retries for a transient DB issue; reconciliation heals.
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

  app.post('/webhooks/whatsapp', async (req, reply) => {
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
    try {
      for (const entry of payload?.entry ?? []) {
        for (const change of entry?.changes ?? []) {
          const value = change?.value;
          if (!value) continue;

          // Delivery receipts for messages we sent.
          for (const status of value.statuses ?? []) {
            const err = status.errors?.[0];
            await applyStatusCallback(status.id, status.status, {
              errorCode: err?.code != null ? String(err.code) : undefined,
              errorMessage: err ? `${err.title ?? ''} ${err.message ?? ''}`.trim() : undefined,
            });
          }

          // Inbound customer messages — replies, and quick-reply button taps.
          for (const message of value.messages ?? []) {
            const from: string | undefined = message.from;
            if (!from) continue;
            const text: string =
              message.text?.body ??
              message.button?.text ??
              message.interactive?.button_reply?.title ??
              message.interactive?.list_reply?.title ??
              '';
            const normalized = text.trim().toLowerCase();

            if (OPT_OUT_KEYWORDS.includes(normalized)) {
              const applied = await applyOptOut(from);
              req.log.info({ from, applied }, 'whatsapp opt-out received');
              continue;
            }

            // COD confirm/cancel taps. context.id is the wamid of the template being answered,
            // which is how we get from a button press back to the specific order.
            const contextId: string | undefined = message.context?.id;
            if (contextId && (normalized === 'confirm order' || normalized === 'cancel order')) {
              const orderId = await resolveOrderFromMessageContext(contextId);
              if (orderId) {
                await recordCodResponse(
                  orderId,
                  normalized === 'confirm order' ? 'confirmed' : 'cancel_requested',
                );
                req.log.info({ from, orderId, decision: normalized }, 'whatsapp COD response');
                continue;
              }
            }

            // Everything else is a human reply. Logged for now; a staff inbox is the next step.
            req.log.info({ from, text: text.slice(0, 200), type: message.type }, 'whatsapp inbound message');
          }
        }
      }
    } catch (err) {
      req.log.error(err);
      // Still ack — Meta would otherwise retry for days over a transient DB blip.
    }
    return reply.send({ status: 'ok' });
  });
}
