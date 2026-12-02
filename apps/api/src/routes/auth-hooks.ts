/**
 * Supabase Auth hooks.
 *
 * Phone login is the storefront's primary path, but Supabase has no native MSG91
 * integration — its built-in SMS providers are Twilio/MessageBird/Vonage, none of which
 * fit an India-only, DLT-registered sender. The "Send SMS" hook closes that gap: Supabase
 * still generates the OTP, owns its expiry, counts failed attempts and mints the session;
 * it just calls us to put the code on the wire.
 *
 * That division matters for security. Nothing here decides whether a login succeeds — this
 * endpoint cannot authenticate anyone. Its whole job is delivery, so the only thing it has
 * to get right is refusing to deliver for anyone who isn't Supabase.
 */
import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sendOtpSms, maskPhone, msg91Configured } from '../lib/msg91';
import { normalizePhone } from '../lib/phone';

/* eslint-disable @typescript-eslint/no-explicit-any */
function rawBodyOf(req: FastifyRequest): string | undefined {
  return (req as any).rawBody;
}

/** Supabase signs hooks with Standard Webhooks; tolerate this much clock skew. */
const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

interface SendSmsHookPayload {
  user?: { id?: string; phone?: string };
  sms?: { otp?: string };
}

/**
 * Standard Webhooks verification (https://www.standardwebhooks.com).
 *
 * The dashboard hands out the secret as `v1,whsec_<base64>`; the HMAC key is the decoded
 * base64, not the display string. Signed content is `id.timestamp.body`, which is why the
 * route needs the raw body — re-serialising the parsed JSON would reorder keys and never
 * match.
 */
function verifySignature(opts: {
  secret: string;
  id: string;
  timestamp: string;
  body: string;
  signatureHeader: string;
}): boolean {
  const base64Secret = opts.secret.replace(/^v1,\s*/, '').replace(/^whsec_/, '');
  let key: Buffer;
  try {
    key = Buffer.from(base64Secret, 'base64');
  } catch {
    return false;
  }
  if (key.length === 0) return false;

  const expected = crypto
    .createHmac('sha256', key)
    .update(`${opts.id}.${opts.timestamp}.${opts.body}`)
    .digest('base64');

  // The header carries a space-delimited list so secrets can be rotated without downtime:
  // during a rotation Supabase signs with both, and either one being valid is a pass.
  return opts.signatureHeader
    .split(' ')
    .map((part) => part.split(',')[1] ?? '')
    .some((candidate) => timingSafeEqual(candidate, expected));
}

/** Constant-time compare that tolerates unequal lengths without throwing. */
function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Reject replays of a captured request even though the signature stays valid forever. */
function timestampIsFresh(timestamp: string): boolean {
  const then = Number(timestamp);
  if (!Number.isFinite(then)) return false;
  const now = Math.floor(Date.now() / 1000);
  return Math.abs(now - then) <= TIMESTAMP_TOLERANCE_SECONDS;
}

export async function authHookRoutes(app: FastifyInstance) {
  /**
   * POST /v1/auth/hooks/send-sms — Supabase "Send SMS" hook.
   *
   * Configure in Supabase → Authentication → Hooks with this URL and the generated secret
   * in SUPABASE_SEND_SMS_HOOK_SECRET. See docs/auth-otp.md.
   */
  app.post(
    '/v1/auth/hooks/send-sms',
    {
      config: {
        // Well above Supabase's own per-hour OTP ceiling, low enough that a leaked URL
        // can't be used to burn our SMS balance. Buckets are keyed per IP, so someone
        // hammering this endpoint exhausts their own quota and cannot starve Supabase's.
        rateLimit: { max: 60, timeWindow: '1 minute' },
      },
    },
    async (req, reply) => {
      const secret = process.env.SUPABASE_SEND_SMS_HOOK_SECRET;
      if (!secret) {
        req.log.error('[auth-hook] SUPABASE_SEND_SMS_HOOK_SECRET is not set — refusing to send');
        return reply
          .code(500)
          .send({ error: { http_code: 500, message: 'SMS delivery is not configured.' } });
      }

      const id = req.headers['webhook-id'] as string | undefined;
      const timestamp = req.headers['webhook-timestamp'] as string | undefined;
      const signature = req.headers['webhook-signature'] as string | undefined;
      const raw = rawBodyOf(req);

      if (!id || !timestamp || !signature || !raw) {
        return reply
          .code(401)
          .send({ error: { http_code: 401, message: 'Missing webhook signature.' } });
      }
      if (!timestampIsFresh(timestamp)) {
        return reply
          .code(401)
          .send({ error: { http_code: 401, message: 'Webhook timestamp outside tolerance.' } });
      }
      if (!verifySignature({ secret, id, timestamp, body: raw, signatureHeader: signature })) {
        req.log.warn('[auth-hook] rejected send-sms call with an invalid signature');
        return reply
          .code(401)
          .send({ error: { http_code: 401, message: 'Invalid webhook signature.' } });
      }

      const payload = req.body as SendSmsHookPayload;
      const phone = normalizePhone(payload?.user?.phone);
      const otp = payload?.sms?.otp;

      if (!phone || !otp) {
        return reply
          .code(400)
          .send({ error: { http_code: 400, message: 'Hook payload missing phone or otp.' } });
      }

      if (!msg91Configured) {
        // Returning 500 rather than 200 keeps Supabase from telling the customer "code
        // sent" when nothing was sent — a silent success here looks to them like a
        // network problem on their end, and they retry forever.
        req.log.error('[auth-hook] MSG91 is not configured — cannot deliver OTP');
        return reply
          .code(500)
          .send({ error: { http_code: 500, message: 'SMS provider is not configured.' } });
      }

      const result = await sendOtpSms(phone, otp, {
        info: (msg) => req.log.info(msg),
        error: (err) => req.log.error(err),
      });

      if (!result.ok) {
        req.log.error(`[auth-hook] OTP delivery failed for ${maskPhone(phone)}: ${result.error}`);
        // 429 makes Supabase surface a "try again shortly" to the client and is safe to
        // retry; anything else is reported as a hard delivery failure.
        const httpCode = result.retryable ? 429 : 500;
        return reply.code(httpCode).send({
          error: {
            http_code: httpCode,
            message: 'Could not send the verification code. Please try again.',
          },
        });
      }

      // Supabase treats any 2xx with an empty/`{}` body as delivered.
      return reply.code(200).send({});
    },
  );
}
