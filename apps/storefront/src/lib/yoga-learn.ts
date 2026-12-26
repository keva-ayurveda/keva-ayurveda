import { checkPersonName, isEmail, normalizePhoneDigits } from "@store/core";
import { yogaLearn } from "@/content/yoga";

/* Helpers for the signed-in yoga views. Pure, no server-only imports. */

/**
 * Plain sentence for a failed enrol call. Most come before any payment, so "not charged" is true; a gateway error can
 * come from the check of an earlier order that may have been paid, so its wording does not say so.
 */
export function enrolErrorText(err: unknown): string {
  const e = yogaLearn.errors;
  switch (apiCode(err)) {
    case "not_enrollable": return e.not_enrollable;
    case "prepaid_unavailable": return e.prepaid_unavailable;
    case "yoga_delivery_unavailable": return e.yoga_delivery_unavailable;
    case "already_enrolled": return e.already_enrolled;
    case "payment_pending": return e.payment_pending;
    case "payment_review": return e.payment_review;
    case "payment_gateway_error": return e.payment_gateway_error;
    default: return e.generic;
  }
}

/** Verify answers after which the payment itself is wrong or unmatched; polling cannot fix them. */
const FINAL_VERIFY_CODES = new Set([
  "invalid_signature", "amount_mismatch", "currency_mismatch", "payment_mismatch",
  "payment_order_mismatch", "order_mismatch", "payment_not_captured",
]);
export const isFinalVerifyFailure = (err: unknown): boolean => {
  const code = apiCode(err);
  return apiStatus(err) === 400 && code !== undefined && FINAL_VERIFY_CODES.has(code);
};

export const apiStatus = (err: unknown): number | undefined => (err as { status?: number } | null)?.status;
export const apiCode = (err: unknown): string | undefined => {
  const c = (err as { body?: { error?: unknown } } | null)?.body?.error;
  return typeof c === "string" ? c : undefined;
};

export interface EnrolFormValues {
  name: string;
  email: string;
  phone: string;
}
export type EnrolFormErrors = Partial<Record<keyof EnrolFormValues, string>>;

/** The API takes a name of 2 to 120 characters here (apps/api/src/lib/yoga.ts), longer than the shared 80. */
export const ENROL_NAME_MAX = 120;

/**
 * The shared rules (@store/core), so an obvious typo is caught before the request; the API stays the judge and
 * normalises the email and the phone. The phone may be any country's number with its code, in any shape; a bare
 * 10 digits is an Indian mobile (`normalizePhoneDigits`, the API's rule too).
 */
export function validateEnrolForm(v: EnrolFormValues): EnrolFormErrors {
  const f = yogaLearn.form.errors;
  const errors: EnrolFormErrors = {};
  if (checkPersonName(v.name, { max: ENROL_NAME_MAX }) !== null) errors.name = f.name;
  if (!isEmail(v.email)) errors.email = f.email;
  if (normalizePhoneDigits(v.phone) === null) errors.phone = f.phone;
  return errors;
}
