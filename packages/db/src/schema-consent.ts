/**
 * Consent records (Keva-owned; see CONSENT.md). Kept in its own file so engine merges into schema.ts only touch
 * the re-export line and the two `consent_code` columns there.
 *
 * `consents` is append-only: every decision is a new row with its own code, and nothing is ever updated or
 * deleted. A website form submission, a checkout, a WhatsApp STOP and a WhatsApp START each add one. Bookings
 * (`appointments.consent_code`) and orders (`orders.consent_code`) keep the code of the consent given with them.
 * A person's current WhatsApp choice is their latest row with `updates` set (lib/consent.ts in the API).
 *
 * `consent_wordings` holds the exact sentences of each version of the tick boxes, so a consent can always be
 * read back as the words the person saw. Add a version when the wording changes; never edit one.
 *
 * API-only (RLS on, no policy): rows hold phone numbers.
 */
import { pgTable, uuid, text, boolean, timestamp, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const consentWordings = pgTable('consent_wordings', {
  /** e.g. '2026-12-24' */
  version: text('version').primaryKey(),
  /** The "authorise Keva to contact me / override DND" box. */
  contactText: text('contact_text').notNull(),
  /** The "send me booking and payment confirmations" box. */
  updatesText: text('updates_text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Where a consent came from. Text with a CHECK, not a pg enum, so a new source is a one-line migration. */
export const CONSENT_SOURCES = [
  'enquiry_form',
  'consultation_form',
  'checkout',
  'whatsapp_stop',
  'whatsapp_start',
  // yoga (client module, see YOGA.md): the yoga enrol form's confirmations box (28 Dec 2026)
  'yoga_enrol',
] as const;

export const consents = pgTable(
  'consents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The consent's own reference, e.g. 'CNS-7K2P9QXM'. Bookings and orders store this. */
    code: text('code').notNull().unique(),
    /** Normalised: digits with the country code, no "+" (lib/phone.ts). */
    phone: text('phone').notNull(),
    /** The signed-in customer, when there was one. */
    userId: uuid('user_id'),
    source: text('source').notNull(),
    /** The contact / DND box: true or false as submitted; null when this source does not ask it. */
    contact: boolean('contact'),
    /** WhatsApp booking, order and payment messages: true or false; null when this source does not ask it. */
    updates: boolean('updates'),
    /** The wording shown with the tick boxes; null for WhatsApp STOP / START, which have no form. */
    wordingVersion: text('wording_version').references(() => consentWordings.version),
    /** The browser that submitted the form, as evidence; null for WhatsApp. */
    userAgent: text('user_agent'),
    /** SHA-256 of the address the form came from (not the address itself); null for WhatsApp. */
    ipHash: text('ip_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    /** A person's history, newest first: the latest decision is their current one. */
    byPhoneCreated: index('consents_phone_created_idx').on(t.phone, t.createdAt),
    sourceKnown: check(
      'consents_source_check',
      sql`${t.source} IN ('enquiry_form', 'consultation_form', 'checkout', 'whatsapp_stop', 'whatsapp_start', 'yoga_enrol')`,
    ),
  }),
);
