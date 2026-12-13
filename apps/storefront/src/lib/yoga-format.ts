import { inr } from "@store/storefront-kit";

/* Display helpers for the yoga pages. No server-only imports: client components use them too. */

/** "month", "3 months", "year", or "N days": the length of access a price buys. */
export function accessLabel(days: number): string {
  if (days === 30) return "month";
  if (days === 365) return "year";
  if (days > 30 && days % 30 === 0) return `${days / 30} months`;
  return days === 1 ? "day" : `${days} days`;
}

/** Paise and access days to "₹1,999/month". */
export function formatYogaPrice(amountPaise: number, accessDays: number): string {
  return `${inr(amountPaise)}/${accessLabel(accessDays)}`;
}

/** "1 month", "3 months", "1 year", "7 days": for "Access for ...". */
export function accessPhrase(days: number): string {
  const label = accessLabel(days);
  return /^\d/.test(label) ? label : `1 ${label}`;
}
