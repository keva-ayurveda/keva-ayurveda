/**
 * Consultation booking payment table (Keva-owned; see CONSULTATION.md). Kept in its own file so engine merges
 * into schema.ts only ever touch the one re-export line there.
 *
 * A booking is a row in `appointments`; this table holds the Razorpay order for it. Money is integer paise.
 * Status is text, not a pg enum: 'created' | 'captured' | 'failed' | 'refunded'.
 */
import { pgTable, uuid, text, integer, timestamp, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const consultationPayments = pgTable(
  'consultation_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * appointments.id. The FK to appointments(id) ON DELETE RESTRICT is created in the migration SQL only:
     * importing `appointments` from './schema' here would be a circular import (schema.ts re-exports this file).
     */
    appointmentId: uuid('appointment_id').notNull(),
    providerOrderId: text('provider_order_id').notNull().unique(),
    providerPaymentId: text('provider_payment_id'),
    /** Paise, read from the settings row on the server when the order is made. */
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    /** 'created' | 'captured' | 'failed' | 'refunded' */
    status: text('status').notNull().default('created'),
    /** Hash of the token the browser holds to confirm this payment; the token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    /** Set when the payment is confirmed; reconciliation's capture time. */
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byAppointment: index('consultation_payments_appointment_idx').on(t.appointmentId),
    /** refund.processed looks the row up by the payment id (shop refunds too, so it must be cheap). */
    byPaymentId: index('consultation_payments_provider_payment_idx').on(t.providerPaymentId),
    /** At most one captured payment per booking. */
    oneCaptured: uniqueIndex('consultation_payments_one_captured')
      .on(t.appointmentId)
      .where(sql`${t.status} = 'captured'`),
    statusKnown: check(
      'consultation_payments_status_check',
      sql`${t.status} IN ('created', 'captured', 'failed', 'refunded')`,
    ),
  }),
);
