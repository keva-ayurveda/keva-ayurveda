/**
 * appointments (Keva-owned module, see APPOINTMENTS.md): the "Swarnabindu dates" label on an enquiry that came from
 * the Swarnabindu page's "Enquire about dates" button (saved as `answers._tag`). Dashboard only; the staff email
 * does not show it.
 */
export function EnquiryTagBadge({ answers }: { answers: Record<string, unknown> | null | undefined }) {
  if (answers?._tag !== 'swarnabindu_dates') return null;
  return <span className="badge">Swarnabindu dates</span>;
}
