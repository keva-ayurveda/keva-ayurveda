/**
 * Phone normalisation, shared by every channel that addresses a customer by number
 * (WhatsApp Cloud API, MSG91 SMS, Supabase Auth phone identities).
 *
 * The rule itself lives in @store/core (packages/core/src/validation.ts, `normalizePhoneDigits`), so the
 * storefront and admin judge a number exactly as the API does. Kept here under its old name for the
 * eighteen call sites: "9876543210", "+91 98765 43210" and "098765-43210" all become "919876543210";
 * anything that cannot be a real number (an Indian number that is not a mobile, too few digits) is null.
 */
export { normalizePhoneDigits as normalizePhone } from '@store/core';
