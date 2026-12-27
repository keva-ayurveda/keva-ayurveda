/* Display helpers for the yoga pages. No server-only imports: client components use them too. */

/** Paise to a price: "₹1,999", or "₹1,799.10" when the amount is not a whole rupee. */
export function formatYogaPrice(amountPaise: number): string {
  const whole = amountPaise % 100 === 0;
  return (
    "₹" +
    (amountPaise / 100).toLocaleString("en-IN", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    })
  );
}

/** The month counts offered when paying. The API accepts 1 to 12 and prices the order itself. */
export const YOGA_MONTH_CHOICES = [1, 2, 3, 6, 12] as const;

/** "26 January 2027" for an ISO date-time, in India's time zone; empty for an unreadable date. */
export function formatYogaDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}
