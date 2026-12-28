/**
 * WhatsApp Cloud API adapter — direct Meta Graph REST, no BSP and no SDK, same shape as the
 * Delhivery adapter. Degrades gracefully: with WHATSAPP_ACCESS_TOKEN absent `whatsappConfigured`
 * is false and every send becomes a logged no-op, so local/dev boots unchanged.
 *
 * Outside the 24-hour customer service window WhatsApp only permits pre-approved templates, so
 * order updates are always template sends — never free text.
 */
import { normalizePhone } from './phone';

// Re-exported so existing `from './whatsapp'` importers keep working; the implementation
// now lives in ./phone because SMS auth needs the identical normalisation.
export { normalizePhone };

const token = process.env.WHATSAPP_ACCESS_TOKEN;
const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const apiVersion = process.env.WHATSAPP_API_VERSION ?? 'v23.0';
const appSecret = process.env.WHATSAPP_APP_SECRET;

export const whatsappConfigured = !!token && !!phoneNumberId;
export const whatsappAppSecret = appSecret;

/**
 * Safety catch for pre-launch: while this is set, sends go only to these numbers and everything
 * else is skipped. Without it a test order against production credentials messages a real
 * customer — Meta has no sandbox for an already-registered number.
 */
const testRecipients = (process.env.WHATSAPP_TEST_RECIPIENTS ?? '')
  .split(',')
  .map((n) => normalizePhone(n))
  .filter((n): n is string => !!n);

/** True when this number is allowed to receive a send under the current allowlist. */
export function isAllowedRecipient(e164: string): boolean {
  return testRecipients.length === 0 || testRecipients.includes(e164);
}

export const whatsappTestModeActive = testRecipients.length > 0;

export interface TemplateComponent {
  type: 'header' | 'body' | 'button';
  sub_type?: string;
  index?: string;
  parameters: ({ type: 'text'; text: string } | { type: 'image'; image: { link: string } })[];
}

export interface SendTemplateInput {
  /** Any format; normalized internally. */
  to: string;
  /** Approved template name, e.g. 'order_confirmation'. */
  template: string;
  /** Must match the approved template's language exactly — en_US, not en. */
  languageCode?: string;
  /** Positional {{1}}..{{n}} body variables, in order. */
  bodyParams?: string[];
  /** Only for templates whose header itself has a variable. */
  headerParams?: string[];
  /** A public https JPEG/PNG for templates whose approved header is IMAGE. Not with headerParams. */
  headerImage?: { link: string };
  /**
   * Dynamic URL-button suffix. Only send this when the approved template's button URL actually
   * ends in a variable — passing it to a static-URL button is rejected with code 132000.
   */
  buttonUrlParam?: string;
  /** Aborts the request, e.g. to stay inside the Supabase Send SMS hook's 5 s budget. */
  signal?: AbortSignal;
}

export interface SendTemplateResult {
  messageId: string;
  waId: string;
}

export class WhatsAppError extends Error {
  readonly code: string;
  readonly subcode?: string;
  readonly httpStatus: number;
  readonly details?: string;

  constructor(msg: string, opts: { code: string; subcode?: string; httpStatus: number; details?: string }) {
    super(msg);
    this.name = 'WhatsAppError';
    this.code = opts.code;
    this.subcode = opts.subcode;
    this.httpStatus = opts.httpStatus;
    this.details = opts.details;
  }

  /**
   * Whether a retry could plausibly succeed. Rate limits and Meta-side faults are worth another
   * pass; a bad template or an unreachable number will fail identically forever.
   */
  get retryable(): boolean {
    if (this.httpStatus >= 500) return true;
    return ['4', '80007', '130429', '131048', '131056'].includes(this.code);
  }
}

/** Human-readable meaning for the Meta error codes that actually show up in production. */
export function explainErrorCode(code: string): string {
  switch (code) {
    case '131026':
      return 'Recipient cannot receive messages — not on WhatsApp, or the number is invalid.';
    case '131047':
      return 'Re-engagement required — outside the 24h window and no template was used.';
    case '131051':
      return 'Unsupported message type.';
    case '132000':
      return 'Template parameter count mismatch — the template expects a different number of variables.';
    case '132001':
      return 'Template does not exist in this WABA, or the language code does not match.';
    case '132005':
      return 'Template text was edited after approval and must be re-approved.';
    case '132007':
      return 'Template violates WhatsApp policy.';
    case '130429':
      return 'Rate limit hit — too many messages in the current window.';
    case '131048':
      return 'Spam rate limit — quality rating has restricted this number.';
    case '133010':
      return 'Phone number is not registered with the Cloud API.';
    case '190':
      return 'Access token expired or invalid — regenerate the System User token.';
    default:
      return 'See Meta Cloud API error reference.';
  }
}

/** Build the Cloud API `components` array for a template send (pure, so it can be tested). */
export function buildTemplateComponents(input: SendTemplateInput): TemplateComponent[] {
  if (input.headerImage && input.headerParams?.length) {
    throw new Error('a template has one header: use headerImage or headerParams, not both');
  }
  const components: TemplateComponent[] = [];
  if (input.headerImage) {
    components.push({
      type: 'header',
      parameters: [{ type: 'image', image: { link: input.headerImage.link } }],
    });
  }
  if (input.headerParams?.length) {
    components.push({
      type: 'header',
      parameters: input.headerParams.map((text) => ({ type: 'text', text })),
    });
  }
  if (input.bodyParams?.length) {
    components.push({
      type: 'body',
      parameters: input.bodyParams.map((text) => ({ type: 'text', text })),
    });
  }
  if (input.buttonUrlParam) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: input.buttonUrlParam }],
    });
  }
  return components;
}

/**
 * Send an approved template. Throws WhatsAppError on any provider failure — callers in the order
 * path must catch, because a messaging outage must never fail an order transition.
 */
export async function sendTemplate(input: SendTemplateInput): Promise<SendTemplateResult> {
  if (!whatsappConfigured) throw new Error('whatsapp_not_configured');

  const to = normalizePhone(input.to);
  if (!to) throw new WhatsAppError('invalid_recipient', { code: 'local_invalid_recipient', httpStatus: 0 });

  const components = buildTemplateComponents(input);

  const sent = await postMessage(
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: input.template,
        language: { code: input.languageCode ?? 'en_US' },
        ...(components.length ? { components } : {}),
      },
    },
    input.signal,
  );

  return { messageId: sent.messageId, waId: sent.waId ?? to };
}

/**
 * POST one message to the Cloud API `/messages` endpoint and parse Meta's reply. Shared by
 * template sends here and session messages in ./whatsapp-messages, so both get identical error
 * handling. Callers check the test allowlist before calling this.
 */
export async function postMessage(
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ messageId: string; waId?: string }> {
  if (!whatsappConfigured) throw new Error('whatsapp_not_configured');

  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    signal,
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new WhatsAppError('whatsapp_bad_response', {
      code: 'bad_response',
      httpStatus: res.status,
      details: text.slice(0, 500),
    });
  }

  if (!res.ok || data?.error) {
    const err = data?.error ?? {};
    const code = String(err.code ?? res.status);
    throw new WhatsAppError(err.message ?? 'whatsapp_send_failed', {
      code,
      subcode: err.error_subcode ? String(err.error_subcode) : undefined,
      httpStatus: res.status,
      details: err.error_data?.details ?? explainErrorCode(code),
    });
  }

  const message = data?.messages?.[0];
  if (!message?.id) {
    throw new WhatsAppError('whatsapp_no_message_id', {
      code: 'no_message_id',
      httpStatus: res.status,
      details: JSON.stringify(data).slice(0, 500),
    });
  }

  return { messageId: message.id as string, waId: data?.contacts?.[0]?.wa_id as string | undefined };
}
