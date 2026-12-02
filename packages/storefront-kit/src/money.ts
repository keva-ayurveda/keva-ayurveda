/** Paise (integer minor units) to a display string, e.g. 94900 → "₹949". */
export function inr(paise: number): string {
  return '₹' + Math.round(paise / 100).toLocaleString('en-IN');
}
