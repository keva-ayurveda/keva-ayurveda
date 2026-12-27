/**
 * Yoga enrolment request bodies and small enrolment rules. No database, no Fastify; unit-tested in
 * src/yoga.test.ts. The routes build on these.
 */
import { z } from 'zod';
import { aurevaPhone } from './yoga-aureva-rules';
import { VALIDATION_MESSAGES as M } from '@store/core';
import { zEmail, zPersonName } from './validators';
import { MONTHS_MAX, MONTHS_MIN } from './aureva';

// ---- Enrolments ----

/**
 * What the learner routes may see of an enrolment row: a `pending` one (payment started, never finished) is
 * not an enrolment yet, so it is treated as none. Payment code reads the row itself and is not affected.
 */
export function learnerVisibleEnrolment<T extends { status: string }>(row: T | null | undefined): T | null {
  return row && row.status !== 'pending' ? row : null;
}

// ---- Request bodies ----

/** Patient field rules, shared by the enrol body and the admin resend body. */
export const patientNameField = zPersonName;
export const patientEmailField = zEmail;
/** Any shape with or without a country code; Indian numbers must be mobiles (aurevaPhone → normalizePhone). */
export const patientPhoneField = z
  .string()
  .trim()
  .min(1, M.required)
  .max(32, M.phoneIntl)
  .refine((p) => aurevaPhone(p) !== null, M.phoneIntl);

/**
 * Enrol body, for a first purchase and for a renewal. Never carries an amount: the price comes from the course row,
 * times `months` (1 when left out). A renewal may leave out the patient details: the ones given the first time are
 * kept, so Aureva gets the same email every time.
 */
export const enrolInput = z
  .object({
    courseSlug: z.string().min(1).max(120),
    name: patientNameField.optional(),
    email: patientEmailField.optional(),
    phone: patientPhoneField.optional(),
    months: z.number().int().min(MONTHS_MIN).max(MONTHS_MAX).default(1),
    /** The "send me booking and payment confirmations" box; read on a first purchase only. */
    whatsappUpdates: z.boolean().optional(),
  })
  .strict();

export const verifyInput = z
  .object({
    paymentId: z.string().uuid(),
    razorpayOrderId: z.string().min(1).max(64),
    razorpayPaymentId: z.string().min(1).max(64),
    razorpaySignature: z.string().min(1).max(256),
  })
  .strict();
