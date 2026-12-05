/**
 * Paise to rupees for display. Whole rupees print without decimals ("₹499"); anything else keeps
 * its paise ("₹449.10"), so the amount on screen is the amount Razorpay will charge. The kit's
 * `inr()` rounds to the rupee, which is fine for a price tag but not for a total someone pays.
 */
export function formatInr(paise: number): string {
  const rupees = paise / 100;
  const whole = paise % 100 === 0;
  return (
    "₹" +
    rupees.toLocaleString("en-IN", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    })
  );
}
