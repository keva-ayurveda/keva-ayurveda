/**
 * Yoga course tables (Keva-owned; see YOGA.md). Kept in their own file so engine merges into
 * schema.ts only ever touch the one re-export line there.
 *
 * "Expired" is not stored: an enrolment is usable when status = 'active' and ends_at > now.
 * Money is integer paise. Status columns are text, not pg enums; allowed values are in the comments.
 */
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  date,
  numeric,
  primaryKey,
  unique,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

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

export const yogaLessons = pgTable(
  'yoga_lessons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => yogaCourses.id, { onDelete: 'cascade' }),
    dayNumber: integer('day_number').notNull(),
    title: text('title'),
    videoProvider: text('video_provider'),
    videoRef: text('video_ref'),
    /** 'ready' | 'coming_soon' */
    status: text('status').notNull().default('coming_soon'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    courseDayUq: unique('yoga_lessons_course_day_uq').on(t.courseId, t.dayNumber),
  }),
);

export const yogaPriceOptions = pgTable('yoga_price_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  courseId: uuid('course_id')
    .notNull()
    .references(() => yogaCourses.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  /** Paise. */
  amount: integer('amount').notNull(),
  accessDays: integer('access_days').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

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
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    customerCourseUq: unique('yoga_enrolments_customer_course_uq').on(t.customerId, t.courseId),
    byCustomer: index('yoga_enrolments_customer_idx').on(t.customerId),
  }),
);

export const yogaPayments = pgTable(
  'yoga_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    enrolmentId: uuid('enrolment_id')
      .notNull()
      .references(() => yogaEnrolments.id, { onDelete: 'restrict' }),
    priceOptionId: uuid('price_option_id')
      .notNull()
      .references(() => yogaPriceOptions.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull().default('razorpay'),
    providerOrderId: text('provider_order_id').notNull().unique(),
    providerPaymentId: text('provider_payment_id'),
    /** Paise, snapshot of the price option at order time. */
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    /** Snapshot of the price option's access_days at order time. */
    accessDays: integer('access_days').notNull(),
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

export const yogaLessonProgress = pgTable(
  'yoga_lesson_progress',
  {
    enrolmentId: uuid('enrolment_id')
      .notNull()
      .references(() => yogaEnrolments.id, { onDelete: 'cascade' }),
    dayNumber: integer('day_number').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.enrolmentId, t.dayNumber] }),
  }),
);

export const yogaChallengeRuns = pgTable(
  'yoga_challenge_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** profiles.id; FK added in the migration SQL only (see yoga_enrolments.customer_id). */
    customerId: uuid('customer_id').notNull(),
    level: text('level').notNull(),
    /** Unused: quiz answers are not stored (the API never writes this; it keeps its default `{}`). */
    quizAnswers: jsonb('quiz_answers').notNull().default({}),
    startedOn: date('started_on').notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byCustomer: index('yoga_challenge_runs_customer_idx').on(t.customerId),
    /** At most one open run per customer; the start route also takes the customer lock. */
    oneOpen: uniqueIndex('yoga_challenge_runs_one_open_uq').on(t.customerId).where(sql`ended_at is null`),
  }),
);

export const yogaChallengeCheckins = pgTable(
  'yoga_challenge_checkins',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => yogaChallengeRuns.id, { onDelete: 'cascade' }),
    dayNumber: integer('day_number').notNull(),
    mood: integer('mood').notNull(),
    energy: integer('energy').notNull(),
    waterGlasses: integer('water_glasses').notNull(),
    sleepHours: numeric('sleep_hours', { precision: 4, scale: 1 }).notNull(),
    dietNote: text('diet_note'),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.runId, t.dayNumber] }),
  }),
);
