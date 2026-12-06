/**
 * Consultation requests from the storefront chat widget: the shapes of `POST /v1/consultations`
 * (`apps/api/src/routes/consultations.ts`) and the client for it. The contract lives in
 * docs/plans/2026-12-06-chatbot.md; change both together.
 */

export type ConsultationEnquiryType = 'consultation' | 'treatment' | 'general_enquiry';

export interface ConsultationInput {
  enquiryType: ConsultationEnquiryType;
  /** 2 to 80 characters: letters, digits, spaces and `- , . / & ( )`. */
  branch: string;
  /** `YYYY-MM-DD`, from 7 to 60 days after today (both included), "today" taken in Asia/Kolkata. */
  preferredDate: string;
  name: string;
  /** Indian mobile number; the API accepts 10 digits with an optional `+91` or `0` in front. */
  phone: string;
  /** Empty string or left out when the visitor gave none. */
  email?: string;
  /** Must be `true`: the visitor saw the consent line before sharing the number. */
  consent: true;
  /** Path of the page the chat was on, without query string or hash. */
  pagePath?: string;
  /** Honeypot. Always send it empty. */
  website: '';
}

export interface ConsultationCreated {
  /** For example `KC-7H2KQ9`. */
  reference: string;
}

/** The store-wide switch for the chat widget, as it appears in `GET /v1/features`. */
export const CONSULTATION_CHAT_FLAG = 'consultation_chat';

type Request = <T>(path: string, opts?: { body?: unknown }) => Promise<T>;

/** Built by `createStoreApi` with its own `request`, so base URL and error handling are shared. */
export function createConsultationsApi(request: Request) {
  return {
    /**
     * Save a request. Rejects with `status: 404` while the feature is switched off, `400` with
     * `body.fields` when a value is refused, `429` when sent too often.
     */
    create: (input: ConsultationInput) => request<ConsultationCreated>('/v1/consultations', { body: input }),
  };
}

/**
 * The per-field messages of a refused request (`400 { error, fields }`), keyed by request field
 * name, or null when the failure was anything else (network, 404, 429, 5xx).
 */
export function consultationFieldErrors(err: unknown): Record<string, string> | null {
  const e = err as { status?: unknown; body?: { fields?: unknown } } | null;
  if (!e || e.status !== 400) return null;
  const fields = e.body?.fields;
  if (!fields || typeof fields !== 'object') return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string' && value) out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}
