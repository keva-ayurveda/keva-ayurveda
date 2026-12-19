/**
 * Consultation module: the payment state of a booking, read from `answers._consultation`.
 * Shows "Paid ₹400", "Refunded ₹400" or "Payment not completed"; nothing for a booking made without paying or one
 * that is not a consultation booking.
 */

/** The API's `answers._consultation.payment` (apps/api/src/lib/consultation.ts, `PaymentState`). */
export type ConsultationPaymentState = 'pending' | 'paid' | 'unpaid' | 'refunded';

const withAmount = (label: string, amount: unknown) =>
  typeof amount === 'number' && Number.isInteger(amount)
    ? `${label} ₹${(amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : label;

export function ConsultationBadge({ answers }: { answers: Record<string, unknown> | null | undefined }) {
  const state = answers?._consultation;
  if (!state || typeof state !== 'object') return null;
  // Stored JSON: any other value falls through to "no badge".
  const { payment, amount } = state as { payment?: ConsultationPaymentState; amount?: unknown };
  if (payment === 'paid') return <span className="badge read">{withAmount('Paid', amount)}</span>;
  if (payment === 'refunded') return <span className="badge archived">{withAmount('Refunded', amount)}</span>;
  if (payment === 'pending') return <span className="badge draft">Payment not completed</span>;
  return null;
}
