/**
 * Consultation booking payment table (Keva-owned; see CONSULTATION.md). Kept in its own file so engine merges
 * into schema.ts only ever touch the one re-export line there.
 *
 * A booking is a row in `appointments`; this table holds the Razorpay order for it. Money is integer paise.
 * Status is text, not a pg enum: 'created' | 'captured' | 'failed' | 'refunded'.
 */
import { pgTable, uuid, text, integer, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { appointments } from './schema';

export const consultationPayments = pgTable(
  'consultation_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appointmentId: uuid('appointment_id')
      .notNull()
      .references(() => appointments.id, { onDelete: 'restrict' }),
    providerOrderId: text('provider_order_id').notNull().unique(),
    providerPaymentId: text('provider_payment_id'),
    /** Paise, read from the settings row on the server when the order is made. */
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    /** 'created' | 'captured' | 'failed' | 'refunded' */
    status: text('status').notNull().default('created'),
    /** Hash of the token the browser holds to confirm this payment; the token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byAppointment: index('consultation_payments_appointment_idx').on(t.appointmentId),
    /** At most one captured payment per booking. */
    oneCaptured: uniqueIndex('consultation_payments_one_captured')
      .on(t.appointmentId)
      .where(sql`${t.status} = 'captured'`),
  }),
);
