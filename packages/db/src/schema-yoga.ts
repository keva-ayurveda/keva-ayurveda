/**
 * Yoga course tables (Keva-owned; see YOGA.md). Kept in their own file so engine merges into
 * schema.ts only ever touch the one re-export line there.
 *
 * Keva sells the course; Aureva Yoga delivers it, so there are no lessons, progress or price options here.
 * Money is integer paise. Status columns are text, not pg enums; allowed values are in the comments.
 */
import { pgTable, uuid, text, integer, boolean, timestamp, unique, index } from 'drizzle-orm/pg-core';

export const yogaCategories = pgTable('yoga_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const yogaCourses = pgTable(
  'yoga_courses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    description: text('description'),
    keywords: text('keywords'),
    /** Null for coming-soon courses that have no length yet. */
    lengthDays: integer('length_days'),
    /** Paise, one-time price. Null until the course is priced. Only the API reads it to charge. */
    price: integer('price'),
    /** Course ID on Aureva Yoga's side; sent with every enrolment. */
    aurevaCourseId: text('aureva_course_id'),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => yogaCategories.id, { onDelete: 'restrict' }),
    /** 'live' | 'coming_soon' | 'hidden' */
    status: text('status').notNull().default('live'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byCategory: index('yoga_courses_category_position_idx').on(t.categoryId, t.position),
  }),
);

export const yogaEnrolments = pgTable(
  'yoga_enrolments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * profiles.id (the auth user id). The FK to profiles(id) ON DELETE CASCADE is created in the
     * migration SQL only: importing `profiles` from './schema' here would be a circular import
     * (schema.ts re-exports this file), which `pnpm boundaries` forbids.
     */
    customerId: uuid('customer_id').notNull(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => yogaCourses.id, { onDelete: 'restrict' }),
    /** 'pending' | 'active' | 'cancelled' */
    status: text('status').notNull().default('pending'),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    endedReason: text('ended_reason'),
    /** Patient details taken at enrolment; sent to Aureva, never logged. */
    patientName: text('patient_name'),
    patientEmail: text('patient_email'),
    patientPhone: text('patient_phone'),
    /** 'none' | 'pending' | 'enrolled' | 'already_enrolled' | 'failed' */
    aurevaStatus: text('aureva_status').notNull().default('none'),
    /** Course status as Aureva reported it on the last successful answer. */
    aurevaCourseStatus: text('aureva_course_status'),
    /** Whether Aureva created a new user account for this patient. */
    aurevaNewUser: boolean('aureva_new_user'),
    aurevaAttempts: integer('aureva_attempts').notNull().default(0),
    aurevaLastAttemptAt: timestamp('aureva_last_attempt_at', { withTimezone: true }),
    aurevaNextAttemptAt: timestamp('aureva_next_attempt_at', { withTimezone: true }),
    aurevaEnrolledAt: timestamp('aureva_enrolled_at', { withTimezone: true }),
    aurevaError: text('aureva_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    customerCourseUq: unique('yoga_enrolments_customer_course_uq').on(t.customerId, t.courseId),
    byCustomer: index('yoga_enrolments_customer_idx').on(t.customerId),
    aurevaDue: index('yoga_enrolments_aureva_due_idx').on(t.aurevaStatus, t.aurevaNextAttemptAt),
  }),
);

export const yogaPayments = pgTable(
  'yoga_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    enrolmentId: uuid('enrolment_id')
      .notNull()
      .references(() => yogaEnrolments.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull().default('razorpay'),
    providerOrderId: text('provider_order_id').notNull().unique(),
    providerPaymentId: text('provider_payment_id'),
    /** Paise, snapshot of the course price at order time. */
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    /** 'created' | 'captured' | 'failed' */
    status: text('status').notNull().default('created'),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byEnrolment: index('yoga_payments_enrolment_idx').on(t.enrolmentId),
  }),
);
