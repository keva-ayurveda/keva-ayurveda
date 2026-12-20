/**
 * Book your consultation: typed client for the public routes (client module, see CONSULTATION.md).
 * Shapes follow apps/api/src/routes/consultation.ts. Amounts are integer paise and always come from the API:
 * no request here carries an amount.
 *
 * Errors arrive as the shared `ApiError` (`status`, `body.error`): `invalid` (400, with `fields`),
 * `not_found` (404: bookings or payments switched off, or a retry/release token that does not open the booking),
 * `fees_not_set` (409), `mismatch` / `not_captured` (409), `refunded` (409: a retried `pay` on a booking that was
 * refunded; book again), `payment_unavailable` (502/503; on a retried `pay` also when the earlier order could not be
 * looked up, so no second order is made), and 429 when rate limited (`book` and `pay` allow 5 a minute per IP).
 */

/** The booking form. `phone` in any common format; `preferredDate` YYYY-MM-DD, today to 90 days ahead (India time). */
export interface ConsultationInput {
  name: string;
  phone: string;
  email?: string;
  visitType: 'new' | 'followup';
  concern: string;
  note?: string;
  location: string;
  preferredDate: string;
  heardFrom?: string;
  /** The form's "send me updates on WhatsApp" tick box. False: no WhatsApp message for this booking. Default true. */
  whatsappUpdates?: boolean;
}

/** Honeypot: render it hidden from people and send whatever it holds (empty for a person). */
type WithHoneypot = ConsultationInput & { website?: string };

/** `GET /v1/consultation/config`. Fees are null unless online payment is on and the fees are set. */
export interface ConsultationConfig {
  bookingEnabled: boolean;
  paymentEnabled: boolean;
  clinicFee: number | null;
  onlineFee: number | null;
}

/** Open Razorpay Checkout with these. Show `amount`, not the fee from `config`: it is the order's own amount. */
export interface ConsultationOrder {
  status: 'pay';
  appointmentId: string;
  /** Lets this guest retry or release their own booking. Keep it in memory only. */
  token: string;
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

/**
 * `POST /v1/consultation/pay`. `paid`: an earlier attempt for this booking was already paid, nothing to charge.
 * `{ ok: true }` without a status is the answer to a filled honeypot.
 */
export type PayResult = ConsultationOrder | { status: 'paid' } | { ok: true; status?: undefined };

export interface PayRetry {
  appointmentId: string;
  token: string;
}

/** A booking's payment state. `offered`: a chat booking shown "Pay now" and "Pay at centre", nothing chosen yet. */
export type ConsultationPayment = 'offered' | 'pending' | 'paid' | 'unpaid' | 'refunded';

/** A chat booking's payment link (`/book-consultation#pay=<appointmentId>.<token>`). Same shape as a retry. */
export type ConsultationLink = PayRetry;

/** The details a chat booking was saved with, as the booking form takes them. `phone` is the 10-digit number or ''. */
export interface LinkDetails {
  name: string;
  phone: string;
  email: string;
  visitType: 'new' | 'followup' | '';
  concern: string;
  location: string;
  preferredDate: string;
}

/**
 * `POST /v1/consultation/link`. `phoneLocked`: a WhatsApp booking whose phone WhatsApp proved; show it read-only.
 * Errors: 404 `not_found` (a link that does not open a chat booking), 410 `expired` (its date has passed, not paid).
 */
export interface LinkBooking {
  details: LinkDetails;
  phoneLocked: boolean;
  payment: ConsultationPayment;
  amount?: number;
  /** The menu's thank-you texts (WhatsApp markup), for the done screen once the booking is confirmed. */
  thanks?: string[];
  /** Present when the booking's source is already known (asked on WhatsApp): don't ask it again. */
  heard?: true;
}

/**
 * What "pay at the centre" did: `marked` now, `already` chosen before, `paid` already paid online (nothing to pay at
 * the centre). Missing from an older API.
 */
export type PayAtCentreResult = 'marked' | 'already' | 'paid';

/** One website chat message, as `POST /v1/chat` sends them. `url` null on a link: use the site's own WhatsApp link. */
export type ChatMessage =
  | { type: 'text'; text: string }
  | { type: 'image' | 'video'; url: string; caption?: string }
  | { type: 'link'; text: string; label: string; url: string | null };

/** What the website chat (`POST /v1/chat`) hands back with the turn that saved an offered consultation. Paise. */
export interface ChatOffer {
  appointmentId: string;
  token: string;
  clinicFee: number;
  onlineFee: number;
  location: string;
  preferredDate: string;
  concern: string;
  /** The menu's thank-you, held back until the visitor chooses how to pay. Missing from an older API. */
  thanks?: ChatMessage[];
}

/** What Razorpay Checkout's success handler receives. */
export interface ConsultationVerifyBody {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

/**
 * One of the signed-in customer's appointments (`GET /v1/consultation/mine`). `limited`: matched by the account's
 * verified email or phone only, so `concern` is empty and `visitType` null. `amount` (paise) once paid or refunded.
 */
export interface MyConsultation {
  id: string;
  /** 'website' | 'whatsapp' | 'chatbot' */
  source: string;
  limited: boolean;
  location: string;
  preferredDate: string | null;
  visitType: string | null;
  concern: string;
  /** 'new' | 'confirmed' | 'completed' | 'no_show' | 'cancelled' */
  status: string;
  /** Null for an appointment not made on the booking page. */
  payment: ConsultationPayment | null;
  amount?: number;
  confirmedFor: string | null;
  createdAt: string;
}

type Request = <T>(path: string, opts?: { body?: unknown; bearer?: string }) => Promise<T>;

/** Built by `createStoreApi` with its own `request`, so base URL, error shape and failure analytics are shared. */
export function createConsultationApi(request: Request) {
  return {
    config: () => request<ConsultationConfig>('/v1/consultation/config'),
    /** Saves the booking without payment. Its id and token let the done screen send `heard`; missing from an older API. */
    book: (input: WithHoneypot, bearer?: string) =>
      request<{ ok: true } & Partial<PayRetry>>('/v1/consultation/book', { body: { website: '', ...input }, bearer }),
    /**
     * Saves the booking (first call) and creates the Razorpay order. A retry after an unfinished payment passes
     * the first answer's `appointmentId` and `token`: it never makes a second booking or a second charge.
     * A 502 `payment_unavailable` on the first call saved nothing; on a retry the booking exists (use `release`).
     */
    pay: (input: WithHoneypot, retry?: PayRetry, bearer?: string) =>
      request<PayResult>('/v1/consultation/pay', {
        body: { website: '', ...input, ...(retry ? { appointmentId: retry.appointmentId, token: retry.token } : {}) },
        bearer,
      }),
    /** The signed-in customer's appointments, newest first. With `bearer` on `book`/`pay`, the booking shows in full. */
    mine: (bearer: string) => request<MyConsultation[]>('/v1/consultation/mine', { bearer }),
    /** After Checkout reports success. A 409 `not_captured` means the webhook will confirm it shortly. */
    verify: (body: ConsultationVerifyBody) =>
      request<{ ok: true }>('/v1/consultation/pay/verify', {
        body: {
          razorpay_order_id: body.razorpay_order_id,
          razorpay_payment_id: body.razorpay_payment_id,
          razorpay_signature: body.razorpay_signature,
        },
      }),
    /** A chat booking's payment link: its details for the form (see `LinkBooking`). */
    link: (body: ConsultationLink) =>
      request<LinkBooking>('/v1/consultation/link', { body: { appointmentId: body.appointmentId, token: body.token } }),
    /**
     * Pay at the centre for a chat booking: from the chat's button (no details) or the page's form (`details`, which
     * replace the booking's). Pass the link's `appointmentId` and `token` to `pay` to pay online instead.
     */
    linkClinic: (body: ConsultationLink & { details?: WithHoneypot }, bearer?: string) =>
      request<{ ok: true; result?: PayAtCentreResult }>('/v1/consultation/link/clinic', {
        body: {
          appointmentId: body.appointmentId,
          token: body.token,
          ...(body.details ? { details: { website: '', ...body.details } } : {}),
        },
        bearer,
      }),
    /**
     * "How did you hear about us?", answered after the booking. `token`: the booking's link token, the `book` answer's
     * token, or its payment token. The first answer is kept.
     */
    heard: (body: PayRetry & { heard: string }) =>
      request<{ ok: true }>('/v1/consultation/heard', {
        body: { appointmentId: body.appointmentId, token: body.token, heard: body.heard },
      }),
    /** "Book without paying" after a `pay`: the booking stays, marked unpaid. */
    release: (body: PayRetry) =>
      request<{ ok: true }>('/v1/consultation/pay/release', {
        body: { appointmentId: body.appointmentId, token: body.token },
      }),
  };
}

export type ConsultationApi = ReturnType<typeof createConsultationApi>;
