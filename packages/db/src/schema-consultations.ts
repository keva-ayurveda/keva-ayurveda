/**
 * Consultation requests from the website chat (Keva-owned; see CHATBOT.md). Kept in their own
 * file so engine merges into schema.ts only ever touch the one re-export line there.
 *
 * One row per finished chat. The row holds a person's name and contact details and nothing
 * about their health: the chat has no free-text field. Only the API reads or writes it
 * (packages/db/sql/05_consultations.sql gives anon/authenticated no access).
 */
import { pgEnum, pgTable, uuid, text, date, timestamp, index } from 'drizzle-orm/pg-core';

export const consultationEnquiryType = pgEnum('consultation_enquiry_type', [
  'consultation',
  'treatment',
  'general_enquiry',
]);

export const consultationStatus = pgEnum('consultation_status', ['new', 'contacted', 'booked', 'closed']);

export const consultations = pgTable(
  'consultations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Shown to the visitor and to staff: a prefix plus 6 characters. */
    reference: text('reference').notNull().unique(),
    enquiryType: consultationEnquiryType('enquiry_type').notNull(),
    branch: text('branch').notNull(),
    /** Calendar day the visitor asked for, `YYYY-MM-DD`. */
    preferredDate: date('preferred_date').notNull(),
    name: text('name').notNull(),
    /** E.164, `+91XXXXXXXXXX`. */
    phone: text('phone').notNull(),
    email: text('email'),
    /** Where the request came from. A closed set in the API: 'chatbot'. */
    source: text('source').notNull().default('chatbot'),
    /** Page the chat was opened on: path only, no query string. */
    pagePath: text('page_path'),
    /** When the visitor agreed to be contacted about this request. */
    consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
    status: consultationStatus('status').notNull().default('new'),
    staffNote: text('staff_note'),
    /** Staff member who last changed the status or note. */
    handledBy: uuid('handled_by'),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    createdIdx: index('consultations_created_at_idx').on(t.createdAt.desc()),
    statusIdx: index('consultations_status_idx').on(t.status),
    phoneIdx: index('consultations_phone_idx').on(t.phone),
  }),
);
