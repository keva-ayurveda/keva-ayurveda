/**
 * Franchise applications table (Keva-owned; see FRANCHISE.md). Kept in its own file so engine merges into
 * schema.ts only ever touch the one re-export line there.
 *
 * One row per application sent from the storefront's /franchise-application form. API-only (RLS on, no
 * policy): it holds a person's contact details, address and business finances.
 * Status is text, not a pg enum: 'new' | 'contacted' | 'closed'.
 */
import { pgTable, uuid, text, date, jsonb, timestamp, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const franchiseApplications = pgTable(
  'franchise_applications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 'new' → 'contacted' → 'closed' */
    status: text('status').notNull().default('new'),
    name: text('name').notNull(),
    /** Normalised: digits with the country code, no "+" (lib/phone.ts). */
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    dateOfBirth: date('date_of_birth').notNull(),
    education: text('education').notNull(),
    occupation: text('occupation').notNull(),
    addressLine1: text('address_line1').notNull(),
    addressLine2: text('address_line2'),
    city: text('city').notNull(),
    state: text('state').notNull(),
    country: text('country').notNull(),
    pinCode: text('pin_code').notNull(),
    /**
     * The form's six business questions, by key: heardFrom, businessBackground, turnover,
     * investmentCapacity, reason, dedicatedPerson. An unanswered question has no key.
     */
    answers: jsonb('answers').notNull().default({}),
    /** When the applicant agreed to be contacted (the form's required tick box). */
    consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
    /** Staff's own note on the application. */
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    /** The admin list: newest first, optionally one status. */
    byStatusCreated: index('franchise_applications_status_created_idx').on(t.status, t.createdAt),
    statusKnown: check('franchise_applications_status_check', sql`${t.status} IN ('new', 'contacted', 'closed')`),
  }),
);
