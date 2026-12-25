/**
 * Consent records (Keva-owned; see CONSENT.md).
 *
 * Every consent decision is one append-only row in `consents` with its own code (CNS-XXXXXXXX): a website form,
 * a checkout, a WhatsApp STOP, a WhatsApp START. Bookings and orders keep the code of the consent given with them
 * (`consent_code`). The exact wording shown is in `consent_wordings`, by version.
 *
 * WhatsApp sending still checks `whatsapp_opt_outs` (isPhoneOptedOut in lib/notifications.ts) before every
 * message. This module keeps that list in step with the consents:
 * - STOP puts the phone on it; nothing more is sent to that number,
 * - START, or a form / checkout submitted with the confirmations box ticked, takes it off again.
 */
import { createHash, randomInt } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { inArray } from 'drizzle-orm';
import { db, schema, CONSENT_SOURCES } from '@store/db';
import { normalizePhone } from './phone';
import { applyOptIn } from './notifications';

// ---- Wording ----

/**
 * The tick boxes' wording, by version: the same rows as `consent_wordings` (seeded by migration 0017). A saved
 * consent keeps its version. Add a version (here, in a migration, and in the storefront's content/consent.ts)
 * when the wording changes; never edit one.
 */
export const CONSENT_WORDING = {
  '2026-12-24': {
    contact:
      'I authorize Keva Ayurveda representative to contact me. I understand that this will override the DND status on my mobile number.',
    updates: 'Send me booking and payment confirmations to this number. You can stop them at any time.',
  },
} as const;

export const CONSENT_VERSION = '2026-12-24' satisfies keyof typeof CONSENT_WORDING;

export type ConsentSource = (typeof CONSENT_SOURCES)[number];

// ---- Codes ----

/** No 0/O, 1/I/L: a code read out over the phone is not misheard. */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 8;

/** A new consent code, e.g. 'CNS-7K2P9QXM' (31^8, about 850 billion). */
export function newConsentCode(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `CNS-${out}`;
}

export const CONSENT_CODE_RE = /^CNS-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

// ---- Building a record ----

export type ConsentInput = {
  phone: string;
  source: ConsentSource;
  /** The contact / DND box; undefined when this source does not ask it. */
  contact?: boolean;
  /** The confirmations box; undefined when this source does not ask it. */
  updates?: boolean;
  userId?: string | null;
  /** The browser and address the form came from, as evidence. Left out for WhatsApp. */
  userAgent?: string | null;
  ip?: string | null;
};

/** SHA-256 of an address: enough to show two submissions came from the same place, without keeping the address. */
export function hashIp(ip: string): string {
  return createHash('sha256').update(`keva-consent:${ip}`).digest('hex');
}

/** The row to insert, or null when the phone cannot be read. Pure, apart from the new code. */
export function consentRow(input: ConsentInput, code: string = newConsentCode()) {
  const phone = normalizePhone(input.phone);
  if (!phone) return null;
  const fromForm = !input.source.startsWith('whatsapp_');
  return {
    code,
    phone,
    userId: input.userId ?? null,
    source: input.source,
    contact: input.contact ?? null,
    updates: input.updates ?? null,
    wordingVersion: fromForm ? CONSENT_VERSION : null,
    userAgent: fromForm && input.userAgent ? input.userAgent.slice(0, 400) : null,
    ipHash: fromForm && input.ip ? hashIp(input.ip) : null,
  } satisfies typeof schema.consents.$inferInsert;
}

/** The browser and address of a request, for a form's consent. */
export function requestEvidence(req: FastifyRequest): { userAgent: string | null; ip: string | null } {
  const ua = req.headers['user-agent'];
  return { userAgent: typeof ua === 'string' ? ua : null, ip: req.ip ?? null };
}

// ---- Saving ----

type Db = typeof db;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Postgres "relation does not exist" (migration 0017 not applied). Drizzle wraps the driver error, so the code may sit on `cause`. */
function isMissingTable(err: unknown): boolean {
  if (err == null || typeof err !== 'object') return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } | null };
  return (e.code ?? e.cause?.code) === '42P01';
}

/**
 * Save a consent and return its code; null when there is nothing to save (unreadable phone, no database, or the
 * consents table not created yet, so a booking is never lost to a missing migration). A code that happens to be
 * taken is drawn again. Pass `tx` to save inside the caller's transaction (checkout).
 */
export async function recordConsent(input: ConsentInput, tx?: Tx | Db): Promise<string | null> {
  const conn = tx ?? db;
  if (!conn) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = consentRow(input);
    if (!row) return null;
    try {
      const [saved] = await conn
        .insert(schema.consents)
        .values(row)
        .onConflictDoNothing({ target: schema.consents.code })
        .returning({ code: schema.consents.code });
      if (saved) return saved.code;
    } catch (err) {
      if (isMissingTable(err)) {
        console.warn('consents table missing: apply migration 0017_consent; consent not recorded');
        return null;
      }
      throw err;
    }
  }
  throw new Error('could not draw a free consent code');
}

/**
 * After a form or checkout: a ticked confirmations box is consent again, so it lifts an earlier WhatsApp STOP for
 * this number (the customer chose this rule on 24 Dec 2026). Unticked changes nothing beyond the one booking or
 * order. Never throws: the booking is already saved.
 */
export async function honourFormConsent(phone: string, updates: boolean | undefined): Promise<void> {
  if (updates !== true) return;
  try {
    await applyOptIn(phone);
  } catch (err) {
    console.warn('consent: could not lift a WhatsApp opt-out', err);
  }
}

/**
 * A website form's consent: saved with the request's browser and address, then a ticked confirmations box lifts a
 * STOP. Returns the code for the booking row, or null when the form sent neither box (an older page) or nothing
 * could be saved. Never throws: a consent that cannot be saved must not lose the booking.
 */
export async function recordFormConsent(
  req: FastifyRequest,
  input: { phone: string; contactConsent?: boolean; whatsappUpdates?: boolean; userId?: string | null },
  source: 'enquiry_form' | 'consultation_form',
): Promise<string | null> {
  if (input.contactConsent === undefined && input.whatsappUpdates === undefined) return null;
  try {
    const code = await recordConsent({
      phone: input.phone,
      source,
      contact: input.contactConsent === true,
      updates: input.whatsappUpdates === true,
      userId: input.userId ?? null,
      ...requestEvidence(req),
    });
    await honourFormConsent(input.phone, input.whatsappUpdates);
    return code;
  } catch (err) {
    req.log.warn({ err }, 'consent not recorded');
    return null;
  }
}

/** A WhatsApp STOP or START, saved after the opt-out list was updated. Never throws. */
export async function recordWhatsappConsent(phone: string, kind: 'stop' | 'start'): Promise<string | null> {
  try {
    return await recordConsent({
      phone,
      source: kind === 'stop' ? 'whatsapp_stop' : 'whatsapp_start',
      updates: kind === 'start',
    });
  } catch (err) {
    console.warn('consent: WhatsApp', kind, 'not recorded', err);
    return null;
  }
}

// ---- Reading ----

export type ConsentView = {
  code: string;
  source: string;
  contact: boolean | null;
  updates: boolean | null;
  wordingVersion: string | null;
  createdAt: string;
};

/** Consents by code, for the admin. A missing table reads as no consents. */
export async function consentsByCode(codes: readonly (string | null | undefined)[]): Promise<Map<string, ConsentView>> {
  const wanted = [...new Set(codes.filter((c): c is string => !!c))];
  const out = new Map<string, ConsentView>();
  if (!db || wanted.length === 0) return out;
  try {
    const rows = await db
      .select({
        code: schema.consents.code,
        source: schema.consents.source,
        contact: schema.consents.contact,
        updates: schema.consents.updates,
        wordingVersion: schema.consents.wordingVersion,
        createdAt: schema.consents.createdAt,
      })
      .from(schema.consents)
      .where(inArray(schema.consents.code, wanted));
    for (const r of rows) out.set(r.code, { ...r, createdAt: r.createdAt.toISOString() });
  } catch (err) {
    if (!isMissingTable(err)) throw err;
  }
  return out;
}
