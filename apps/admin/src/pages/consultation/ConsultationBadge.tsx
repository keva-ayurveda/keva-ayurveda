/**
 * Consultation module: the payment state of a booking, read from `answers._consultation`.
 * Shows "Paid ₹400" or "Payment not completed"; nothing for a booking made without paying or one
 * that is not a consultation booking.
 */
export function ConsultationBadge({ answers }: { answers: Record<string, unknown> | null | undefined }) {
  const state = answers?._consultation;
  if (!state || typeof state !== 'object') return null;
  const { payment, amount } = state as { payment?: unknown; amount?: unknown };
  if (payment === 'paid') {
    const rupees = typeof amount === 'number' && Number.isInteger(amount) ? amount / 100 : null;
    return (
      <span className="badge read">
        {rupees === null ? 'Paid' : `Paid ₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
      </span>
    );
  }
  if (payment === 'pending') return <span className="badge draft">Payment not completed</span>;
  return null;
}
