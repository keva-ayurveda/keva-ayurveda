/* Display helpers for the yoga pages. No server-only imports: client components use them too. */

/** Paise to a one-time price: "₹1,999", or "₹1,799.10" when the amount is not a whole rupee. */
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
