import { MOBILE_RE } from "../components/store/checkout/india";

/**
 * Country codes a phone box offers (Keva, 25 Dec 2026: patients abroad enquire and book too). India first and the
 * default; then the Gulf, where many enquiries come from, then others. Used by the enquiry popup and the
 * consultation form.
 *
 * The API (lib/phone.ts) keeps a number only when it has 11 to 15 digits with its country code, and reads a bare
 * 10 digits as an Indian mobile. So a country whose whole number is 10 digits or fewer cannot be offered: that is
 * why Singapore (65 + 8 digits) is not in the list.
 */
export const COUNTRY_CODES: readonly { code: string; name: string }[] = [
  { code: "91", name: "India" },
  { code: "971", name: "UAE" },
  { code: "966", name: "Saudi Arabia" },
  { code: "974", name: "Qatar" },
  { code: "968", name: "Oman" },
  { code: "965", name: "Kuwait" },
  { code: "973", name: "Bahrain" },
  { code: "1", name: "USA / Canada" },
  { code: "44", name: "UK" },
  { code: "61", name: "Australia" },
  { code: "64", name: "New Zealand" },
  { code: "60", name: "Malaysia" },
  { code: "49", name: "Germany" },
  { code: "33", name: "France" },
  { code: "977", name: "Nepal" },
  { code: "94", name: "Sri Lanka" },
  { code: "880", name: "Bangladesh" },
];

/** What a phone box keeps: India's 10 digits as on the checkout, elsewhere up to 12 digits. */
export function typedPhone(raw: string, country: string): string {
  const digits = raw.replace(/\D/g, "");
  return country === "91"
    ? digits.replace(/^(?:91|0)(?=\d{10}$)/, "").slice(0, 10)
    : digits.replace(/^0+/, "").slice(0, 12);
}

/**
 * India: 10 digits starting 6 to 9. Elsewhere: 6 to 12 digits, and 11 to 15 with the country code, which is what
 * the API accepts (fewer would be read as an Indian number or refused).
 */
export function validPhone(phone: string, country: string): boolean {
  if (country === "91") return MOBILE_RE.test(phone);
  const whole = country.length + phone.length;
  return /^\d{6,12}$/.test(phone) && whole >= 11 && whole <= 15;
}
