/**
 * Zod fields built on the shared rules in @store/core (packages/core/src/validation.ts), so a body the
 * storefront or admin lets through is a body the API accepts, and the same message comes back when it
 * does not. Use these instead of `z.string().email()` or an inline regex.
 */
import { z } from 'zod';
import {
  DISCOUNT_CODE_RE,
  DISCOUNT_CODE_MAX,
  EMAIL_MAX,
  EMAIL_RE,
  HSN_RE,
  IN_PIN_RE,
  MACHINE_KEY_RE,
  MACHINE_KEY_MAX,
  PERSON_NAME_RE,
  PERSON_NAME_MAX,
  PLACE_RE,
  PLACE_MAX,
  POSTCODE_RE,
  SKU_RE,
  SKU_MAX,
  SLUG_MAX,
  SLUG_RE,
  URL_MAX,
  VALIDATION_MESSAGES as M,
  isHttpUrl,
  isValidGstin,
  normalizePhoneDigits,
} from '@store/core';

/** An email, trimmed and lower-cased. */
export const zEmail = z.string().trim().toLowerCase().max(EMAIL_MAX, M.tooLong(EMAIL_MAX)).regex(EMAIL_RE, M.email);

/** An email that may be left blank; blank becomes undefined. */
export const zOptionalEmail = z
  .union([z.literal(''), zEmail])
  .optional()
  .transform((v) => (v ? v : undefined));

/** A phone number in any shape, kept as digits with its country code ("919876543210"). */
export const zPhoneDigits = z
  .string()
  .trim()
  .min(1, M.required)
  .max(32, M.phoneIntl)
  .transform((raw, ctx) => {
    const digits = normalizePhoneDigits(raw);
    if (!digits) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: M.phoneIntl });
      return z.NEVER;
    }
    return digits;
  });

/** A phone number in any shape, kept as E.164 ("+919876543210"): the shape orders and profiles store. */
export const zPhoneE164 = zPhoneDigits.transform((digits) => `+${digits}`);

/** A phone that may be left blank (seller and location records); blank stays blank. */
export const zOptionalPhoneE164 = z.union([z.literal(''), zPhoneE164]);

/** A phone kept exactly as typed (carriers read it as is), but it must be a real number. */
export const zPhoneAsTyped = z
  .string()
  .trim()
  .max(20, M.phoneIntl)
  .refine((p) => normalizePhoneDigits(p) !== null, M.phoneIntl);
export const zOptionalPhoneAsTyped = z.union([z.literal(''), zPhoneAsTyped]);

export const zPincode = z.string().trim().regex(IN_PIN_RE, M.pincode);
export const zOptionalPincode = z.union([z.literal(''), zPincode]);
export const zPostcode = z.string().trim().regex(POSTCODE_RE, M.postcode);

export const zPersonName = z.string().trim().max(PERSON_NAME_MAX, M.tooLong(PERSON_NAME_MAX)).regex(PERSON_NAME_RE, M.personName);
export const zPlace = z.string().trim().max(PLACE_MAX, M.tooLong(PLACE_MAX)).regex(PLACE_RE, M.place);

/** A GSTIN with a valid check character, upper-cased. Blank is allowed (pre-registration). */
export const zOptionalGstin = z
  .string()
  .trim()
  .transform((g) => g.replace(/\s+/g, '').toUpperCase())
  .refine((g) => !g || isValidGstin(g), M.gstin);

export const zHsn = z.string().trim().regex(HSN_RE, M.hsn);
export const zOptionalHsn = z
  .union([z.literal(''), zHsn])
  .nullable()
  .optional()
  .transform((v) => (v ? v : null));

export const zSku = z.string().trim().max(SKU_MAX, M.tooLong(SKU_MAX)).regex(SKU_RE, M.sku);
export const zOptionalSku = z
  .union([z.literal(''), zSku])
  .nullable()
  .optional()
  .transform((v) => (v ? v : null));

export const zDiscountCode = z
  .string()
  .trim()
  .max(DISCOUNT_CODE_MAX, M.tooLong(DISCOUNT_CODE_MAX))
  .regex(DISCOUNT_CODE_RE, M.discountCode);

export const zMachineKey = z.string().trim().max(MACHINE_KEY_MAX, M.tooLong(MACHINE_KEY_MAX)).regex(MACHINE_KEY_RE, M.machineKey);

export const zSlug = z.string().trim().min(1, M.required).max(SLUG_MAX, M.tooLong(SLUG_MAX)).regex(SLUG_RE, M.slug);

/** An absolute http(s) URL. */
export const zHttpUrl = z
  .string()
  .trim()
  .max(URL_MAX, M.tooLong(URL_MAX))
  .refine((u) => isHttpUrl(u), M.url);
export const zHttpsUrl = z
  .string()
  .trim()
  .max(URL_MAX, M.tooLong(URL_MAX))
  .refine((u) => isHttpUrl(u, { https: true }), M.httpsUrl);

/** Trimmed free text within its limits; `required` fails a whitespace-only value. */
export const zText = (max: number, { min = 1 }: { min?: number } = {}) =>
  z.string().trim().min(min, min <= 1 ? M.required : M.tooShort(min)).max(max, M.tooLong(max));

/** Optional trimmed text; blank becomes undefined. */
export const zOptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, M.tooLong(max))
    .optional()
    .transform((v) => (v ? v : undefined));
