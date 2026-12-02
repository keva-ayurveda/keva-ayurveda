/**
 * Phone normalisation, shared by every channel that addresses a customer by number
 * (WhatsApp Cloud API, MSG91 SMS, Supabase Auth phone identities).
 *
 * Kept provider-neutral on purpose: the OTP hook must agree with WhatsApp on what
 * "the same number" means, or a customer signing in as 9876543210 and a customer
 * receiving order updates as +91 98765 43210 become two different people.
 */

/**
 * Indian mobile numbers reach us in every shape customers type them: "9876543210",
 * "+91 98765 43210", "098765-43210". Providers want digits only, country code included.
 * Returns null when the result can't be a valid number rather than sending a malformed one.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  // Trunk prefix on a domestic number: 0XXXXXXXXXX
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  // Bare 10-digit domestic number — assume India, our only shipping market.
  if (digits.length === 10) digits = `91${digits}`;
  // 00 international prefix
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 11 || digits.length > 15) return null;
  return digits;
}
