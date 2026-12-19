/**
 * Book your consultation: typed client for the five public routes (client module, see CONSULTATION.md).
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

/** What Razorpay Checkout's success handler receives. */
export interface ConsultationVerifyBody {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

type Request = <T>(path: string, opts?: { body?: unknown }) => Promise<T>;

/** Built by `createStoreApi` with its own `request`, so base URL, error shape and failure analytics are shared. */
export function createConsultationApi(request: Request) {
  return {
    config: () => request<ConsultationConfig>('/v1/consultation/config'),
    /** Saves the booking without payment. Always `{ ok: true }` on success. */
    book: (input: WithHoneypot) =>
      request<{ ok: true }>('/v1/consultation/book', { body: { website: '', ...input } }),
    /**
     * Saves the booking (first call) and creates the Razorpay order. A retry after an unfinished payment passes
     * the first answer's `appointmentId` and `token`: it never makes a second booking or a second charge.
     * A 502 `payment_unavailable` on the first call saved nothing; on a retry the booking exists (use `release`).
     */
    pay: (input: WithHoneypot, retry?: PayRetry) =>
      request<PayResult>('/v1/consultation/pay', {
        body: { website: '', ...input, ...(retry ? { appointmentId: retry.appointmentId, token: retry.token } : {}) },
      }),
    /** After Checkout reports success. A 409 `not_captured` means the webhook will confirm it shortly. */
    verify: (body: ConsultationVerifyBody) =>
      request<{ ok: true }>('/v1/consultation/pay/verify', {
        body: {
          razorpay_order_id: body.razorpay_order_id,
          razorpay_payment_id: body.razorpay_payment_id,
          razorpay_signature: body.razorpay_signature,
        },
      }),
    /** "Book without paying" after a `pay`: the booking stays, marked unpaid. */
    release: (body: PayRetry) =>
      request<{ ok: true }>('/v1/consultation/pay/release', {
        body: { appointmentId: body.appointmentId, token: body.token },
      }),
  };
}

export type ConsultationApi = ReturnType<typeof createConsultationApi>;
