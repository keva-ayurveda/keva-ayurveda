/**
 * MSG91 SMS adapter — direct REST against the Flow API, no SDK, same shape as the
 * WhatsApp and Delhivery adapters. Degrades gracefully: without MSG91_AUTH_KEY
 * `msg91Configured` is false and every send becomes a logged no-op, so local/dev boots
 * unchanged.
 *
 * We deliberately use the Flow API (/api/v5/flow/) rather than MSG91's own OTP API
 * (/api/v5/otp). MSG91's OTP endpoints generate *and* verify the code themselves, which
 * would put a second source of truth next to Supabase Auth — two expiry clocks, two
 * retry counters, and a verified phone in MSG91 that Supabase never hears about. Here
 * Supabase owns generation, expiry, attempt limits and the session; MSG91 is only a
 * delivery pipe for a code we are handed.
 *
 * Indian SMS is DLT-regulated: the template and its sender ID must be registered with a
 * telecom operator before a single message is delivered, and the text we send has to
 * match the approved template exactly. That is why the body is a template id plus
 * variables rather than free text.
 */
import { normalizePhone } from './phone';

const authKey = process.env.MSG91_AUTH_KEY;
const otpTemplateId = process.env.MSG91_OTP_TEMPLATE_ID;
const senderId = process.env.MSG91_SENDER_ID;
/**
 * DLT templates name their own variables ("##otp##", "##var1##"…), and MSG91 matches the
 * JSON key to that name. Configurable because the approved template is created in the
 * MSG91 dashboard, not here.
 */
const otpVarName = process.env.MSG91_OTP_VAR_NAME ?? 'otp';

const BASE_URL = 'https://control.msg91.com/api/v5';

export const msg91Configured = !!authKey && !!otpTemplateId;

/**
 * Same pre-launch safety catch as WhatsApp: while set, sends go only to these numbers.
 * An OTP is triggered by anyone who types a phone number into the login form, so without
 * this a staging deploy pointed at production credentials texts real strangers.
 */
const testRecipients = (process.env.MSG91_TEST_RECIPIENTS ?? '')
  .split(',')
  .map((n) => normalizePhone(n))
  .filter((n): n is string => !!n);

export const msg91TestModeActive = testRecipients.length > 0;

/** True when this number is allowed to receive a send under the current allowlist. */
export function isAllowedRecipient(e164: string): boolean {
  return testRecipients.length === 0 || testRecipients.includes(e164);
}

export interface SendResult {
  ok: boolean;
  /** Present when MSG91 accepted the message; useful for correlating delivery reports. */
  requestId?: string;
  /** Machine-readable reason, safe to log. Never contains the OTP. */
  error?: string;
  /** True when the failure is worth retrying (transport/5xx) rather than permanent. */
  retryable?: boolean;
}

interface Logger {
  info: (msg: string) => void;
  error: (err: unknown) => void;
}

const noopLog: Logger = { info: () => {}, error: () => {} };

/**
 * Deliver a login OTP over SMS.
 *
 * `to` may be in any shape the customer typed; it is normalised to digits-with-country-code
 * before sending. The OTP itself is never logged — an access-log line containing a live
 * code is a credential leak into whatever aggregates our logs.
 */
export async function sendOtpSms(
  to: string,
  otp: string,
  log: Logger = noopLog,
): Promise<SendResult> {
  const mobiles = normalizePhone(to);
  if (!mobiles) return { ok: false, error: 'invalid_phone' };

  if (!msg91Configured) {
    log.info(`[msg91] not configured — skipping OTP send to ${maskPhone(mobiles)}`);
    return { ok: false, error: 'not_configured' };
  }
  if (!isAllowedRecipient(mobiles)) {
    log.info(`[msg91] test mode — skipping OTP send to ${maskPhone(mobiles)}`);
    return { ok: false, error: 'not_in_test_allowlist' };
  }

  const body: Record<string, unknown> = {
    template_id: otpTemplateId,
    short_url: '0',
    // Ask MSG91 to resolve submission synchronously so a rejected template or a dead
    // number surfaces here, while Supabase is still waiting, instead of silently
    // vanishing into an async queue the customer never hears about.
    realTimeResponse: '1',
    recipients: [{ mobiles, [otpVarName]: otp }],
  };
  if (senderId) body.sender = senderId;

  // Supabase gives the hook a bounded window before it treats the send as failed; a
  // hung TCP connection to MSG91 must not hold the request open past that.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(`${BASE_URL}/flow/`, {
      method: 'POST',
      headers: {
        authkey: authKey as string,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let payload: { type?: string; message?: string; request_id?: string } = {};
    try {
      payload = JSON.parse(text) as typeof payload;
    } catch {
      // MSG91 returns HTML on some gateway errors; fall through to the status check.
    }

    // MSG91 answers 200 with {"type":"error"} for template/DLT rejections, so the HTTP
    // status alone is not enough to call a send successful.
    if (!res.ok || payload.type === 'error') {
      const reason = payload.message ?? `http_${res.status}`;
      log.error(`[msg91] OTP send failed for ${maskPhone(mobiles)}: ${reason}`);
      return { ok: false, error: reason, retryable: res.status >= 500 };
    }

    log.info(`[msg91] OTP sent to ${maskPhone(mobiles)}`);
    return { ok: true, requestId: payload.request_id };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    log.error(`[msg91] OTP send ${aborted ? 'timed out' : 'threw'} for ${maskPhone(mobiles)}`);
    return { ok: false, error: aborted ? 'timeout' : 'network_error', retryable: true };
  } finally {
    clearTimeout(timeout);
  }
}

/** 919876543210 → 91987•••210. Enough to correlate a support ticket, not enough to dial. */
export function maskPhone(e164: string): string {
  if (e164.length < 8) return '•••';
  return `${e164.slice(0, 5)}•••${e164.slice(-3)}`;
}
