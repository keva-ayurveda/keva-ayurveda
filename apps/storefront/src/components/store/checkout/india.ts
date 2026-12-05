/**
 * Indian address helpers for checkout.
 *
 * IN_STATES mirrors `IN_STATES` in packages/core (the names the API's serviceability lookup
 * returns). The storefront does not depend on @store/core yet; if it ever does, import it from
 * there instead and delete this copy.
 */
export const IN_STATES = [
  "Andaman & Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra & Nagar Haveli and Daman & Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu & Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

export const isState = (s: string | null | undefined): s is (typeof IN_STATES)[number] =>
  !!s && (IN_STATES as readonly string[]).includes(s);

/** Indian PIN codes are six digits and never start with 0 (the API's own rule). */
export const PIN_RE = /^[1-9]\d{5}$/;

/** A 10-digit Indian mobile number starts with 6, 7, 8 or 9. */
export const MOBILE_RE = /^[6-9]\d{9}$/;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Whatever reaches the mobile field, as the bare 10 digits it holds. The field shows a fixed
 * "+91", but autofill and paste bring "+91 98765 43210", "919876543210", "098765…": a known
 * country code or trunk 0 comes off first, so "+91 98765…" isn't misread as "9198765…".
 */
export function typedMobile(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("0091")) d = d.slice(4);
  else if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}
