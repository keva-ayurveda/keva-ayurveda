/**
 * Yoga enrolment request bodies and small enrolment rules. No database, no Fastify; unit-tested in
 * src/yoga.test.ts. The routes build on these.
 */
import { z } from 'zod';
import { aurevaPhone } from './yoga-aureva-rules';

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
export const patientNameField = z.string().trim().min(2).max(120);
export const patientEmailField = z.string().trim().toLowerCase().email().max(254);
export const patientPhoneField = z
  .string()
  .trim()
  .min(7)
  .max(20)
  .regex(/^[0-9 +-]+$/)
  .refine((p) => aurevaPhone(p) !== null);

/** Enrol body. Never carries an amount: the price comes from the course row. */
export const enrolInput = z
  .object({
    courseSlug: z.string().min(1).max(120),
    name: patientNameField,
    email: patientEmailField,
    phone: patientPhoneField,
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
