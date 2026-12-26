/**
 * Yoga admin request bodies and course rules (Keva-owned; see YOGA.md). No database, no Fastify,
 * so tests import this directly. Routes live in routes/admin-yoga.ts.
 */
import { z } from 'zod';
import { SLUG_RE } from '@store/core';
import { aurevaPhone } from './yoga-aureva-rules';
import { patientEmailField, patientNameField, patientPhoneField } from './yoga';

export const COURSE_STATUSES = ['live', 'coming_soon', 'hidden'] as const;
export const YOGA_SEARCH_MAX = 100;
export const PRICE_MAX = 10_000_000;
export const PAYMENT_STATUSES = ['created', 'captured', 'failed'] as const;
export const AUREVA_STATUSES = ['none', 'pending', 'enrolled', 'already_enrolled', 'failed'] as const;
export const REASON_MAX = 500;

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional();

const slug = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(SLUG_RE, 'lowercase letters, digits and hyphens');

const courseFields = {
  slug,
  title: text(160).min(1),
  subtitle: optionalText(300),
  description: optionalText(10_000),
  keywords: optionalText(500),
  lengthDays: z.number().int().min(1).max(3650).nullable().optional(),
  categoryId: z.string().uuid(),
  status: z.enum(COURSE_STATUSES),
  position: z.number().int().min(0).max(100_000),
  /** Paise, one-time price. Null until the course is priced. */
  price: z.number().int().min(1).max(PRICE_MAX).nullable(),
  /** Aureva's id for the course, e.g. `meru_dhanda`. */
  aurevaCourseId: z.string().regex(/^[a-z0-9_]{1,64}$/).nullable(),
};

export const courseCreateInput = z
  .object({
    ...courseFields,
    status: courseFields.status.default('hidden'),
    position: courseFields.position.default(0),
    price: courseFields.price.optional(),
    aurevaCourseId: courseFields.aurevaCourseId.optional(),
  })
  .strict();

export const coursePatchInput = z
  .object(courseFields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');

/** A course can be set `live` only when it can be sold: a price above zero and an Aureva course id. */
export function canGoLive(c: { price: number | null; aurevaCourseId: string | null }): boolean {
  return c.price !== null && c.price > 0 && !!c.aurevaCourseId;
}

/**
 * True when a course save touches status, price or aurevaCourseId and the merged result is `live` without
 * both. Saves that touch none of them are never blocked, so an old live course's title stays editable.
 */
export function wouldBreakSelling(
  before: { status: string; price: number | null; aurevaCourseId: string | null },
  patch: { status?: string; price?: number | null; aurevaCourseId?: string | null; [other: string]: unknown },
): boolean {
  if (!('status' in patch || 'price' in patch || 'aurevaCourseId' in patch)) return false;
  const merged = { ...before, ...patch };
  return merged.status === 'live' && !canGoLive(merged);
}

export const paymentListQuery = z.object({
  q: z.string().trim().max(YOGA_SEARCH_MAX).optional(),
  courseId: z.string().uuid().optional(),
  status: z.enum(PAYMENT_STATUSES).optional(),
  aureva: z.enum(AUREVA_STATUSES).optional(),
});

/** Corrections to the patient's details before sending to Aureva again; fields not given stay as they are. */
export const resendInput = z
  .object({
    name: patientNameField.optional(),
    email: patientEmailField.optional(),
    phone: patientPhoneField.optional(),
  })
  .strict();

export const cancelInput = z.object({ reason: text(REASON_MAX).min(1) }).strict();

/**
 * Which of the given patient fields differ from the stored ones (names only). Email is already
 * lower-cased by the input schema; phones are compared as Aureva would receive them, so a
 * re-formatted number is not a change.
 */
export function changedPatientFields(
  before: { patientName: string | null; patientEmail: string | null; patientPhone: string | null },
  given: { name?: string; email?: string; phone?: string },
): ('name' | 'email' | 'phone')[] {
  const out: ('name' | 'email' | 'phone')[] = [];
  if (given.name !== undefined && given.name !== before.patientName) out.push('name');
  if (given.email !== undefined && given.email.toLowerCase() !== (before.patientEmail ?? '').toLowerCase()) out.push('email');
  if (given.phone !== undefined && aurevaPhone(given.phone) !== (before.patientPhone ? aurevaPhone(before.patientPhone) : null)) out.push('phone');
  return out;
}
