import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { addDays, isIsoDate, istDateOf } from './report-range';

/**
 * Consultation-request rules that need no database (Keva-owned; see CHATBOT.md and
 * docs/plans/2026-12-06-chatbot.md): input checks, phone normalisation, the reference, the
 * date window and the admin search. Kept apart from routes/consultations.ts so every rule here
 * is unit-tested (src/consultations.test.ts).
 */

export const ENQUIRY_TYPES = ['consultation', 'treatment', 'general_enquiry'] as const;
export type EnquiryType = (typeof ENQUIRY_TYPES)[number];

export const CONSULTATION_STATUSES = ['new', 'contacted', 'booked', 'closed'] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

/** Where a request came from. A closed set: the value is shown to staff as stored. */
export const CONSULTATION_SOURCE = 'chatbot';

// ---------------- Reference ----------------

export const REFERENCE_PREFIX = 'KC-';
/** No 0/O, 1/I/L: a reference is read out over the phone. */
export const REFERENCE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const REFERENCE_LENGTH = 6;

/** A new reference. `pick(n)` returns an integer in [0, n); the default is cryptographically random. */
export function generateReference(pick: (n: number) => number = randomInt): string {
  let out = REFERENCE_PREFIX;
  for (let i = 0; i < REFERENCE_LENGTH; i++) out += REFERENCE_ALPHABET[pick(REFERENCE_ALPHABET.length)];
  return out;
}

// ---------------- Phone ----------------

/**
 * An Indian mobile number as `+91XXXXXXXXXX`, or null when it is not one.
 * Accepts `9876543210`, `09876543210`, `+919876543210` and `919876543210`, with spaces or dashes.
 * What is left must be 10 digits starting 6 to 9.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s-]/g, '');
  const m = /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(compact);
  return m ? `+91${m[1]}` : null;
}

// ---------------- Preferred date ----------------

/** The earliest day a visitor may ask for, in days after today. */
export const MIN_DAYS_AHEAD = 7;
/** How far ahead a visitor may ask for, in days after today. */
export const MAX_DAYS_AHEAD = 60;

/** First and last day a request may ask for, both included. "Today" is the Asia/Kolkata day of `now`. */
export function dateWindow(now: Date): { min: string; max: string } {
  const today = istDateOf(now);
  return { min: addDays(today, MIN_DAYS_AHEAD), max: addDays(today, MAX_DAYS_AHEAD) };
}

/** True for a real `YYYY-MM-DD` date inside the window. */
export function isDateInWindow(date: string, now: Date): boolean {
  if (!isIsoDate(date)) return false;
  const { min, max } = dateWindow(now);
  // Same fixed-width format on both sides, so string order is date order.
  return date >= min && date <= max;
}

// ---------------- Page path ----------------

export const PAGE_PATH_MAX = 200;

/**
 * The path part of where the chat was opened: query string and hash removed.
 * Null when it does not start with a single `/`, or is too long.
 */
export function cleanPagePath(input: string): string | null {
  const path = input.trim().split(/[?#]/)[0] ?? '';
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  if (path.length > PAGE_PATH_MAX) return null;
  // No control characters or spaces: the value is shown to staff.
  if (/[\s\u0000-\u001f\u007f<>]/.test(path)) return null;
  return path;
}

// ---------------- Request body ----------------

const BRANCH_RE = /^[A-Za-z0-9 \-,./&()]+$/;

const requestShape = z.object({
  enquiryType: z.enum(ENQUIRY_TYPES),
  branch: z.string().trim().min(2).max(80).regex(BRANCH_RE),
  preferredDate: z.string(),
  // Inner runs of spaces and line breaks become one space, so a name is always one line.
  name: z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(2).max(60).regex(/^[^<>]*$/)),
  phone: z.string().max(40),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).nullish(),
  consent: z.literal(true),
  pagePath: z.string().max(2000).nullish(),
});

const FIELD_MESSAGES: Record<string, string> = {
  enquiryType: 'Choose what the request is about.',
  branch: 'Choose a branch.',
  preferredDate: `Choose a date from ${MIN_DAYS_AHEAD} to ${MAX_DAYS_AHEAD} days from today.`,
  name: 'Enter your name (2 to 60 characters).',
  phone: 'Enter a 10-digit mobile number.',
  email: 'Enter a valid email address, or leave it empty.',
  consent: 'Consent is needed to save the request.',
  pagePath: 'Invalid page path.',
};

export interface ConsultationInput {
  enquiryType: EnquiryType;
  branch: string;
  preferredDate: string;
  name: string;
  /** `+91XXXXXXXXXX` */
  phone: string;
  email: string | null;
  pagePath: string | null;
}

export type ParsedConsultation =
  | { ok: true; data: ConsultationInput }
  | { ok: false; fields: Record<string, string> };

/**
 * Check a request body. Returns the values to store, or one message per bad field.
 * The messages never repeat what was sent.
 */
export function parseConsultation(body: unknown, now: Date): ParsedConsultation {
  const fields: Record<string, string> = {};
  const flag = (field: string) => {
    fields[field] ??= FIELD_MESSAGES[field] ?? 'Invalid value.';
  };

  const parsed = requestShape.safeParse(body ?? {});
  if (!parsed.success) {
    for (const issue of parsed.error.issues) flag(String(issue.path[0] ?? 'body'));
  }
  // The checks below need only their own field, so they run even when another field failed
  // and the visitor sees every problem at once.
  const raw = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

  const phone = typeof raw.phone === 'string' ? normalizePhone(raw.phone) : null;
  if (!phone) flag('phone');

  if (typeof raw.preferredDate !== 'string' || !isDateInWindow(raw.preferredDate, now)) flag('preferredDate');

  let pagePath: string | null = null;
  if (typeof raw.pagePath === 'string') {
    pagePath = cleanPagePath(raw.pagePath);
    if (pagePath === null) flag('pagePath');
  }

  if (!parsed.success || Object.keys(fields).length > 0 || !phone) return { ok: false, fields };
  return {
    ok: true,
    data: {
      enquiryType: parsed.data.enquiryType,
      branch: parsed.data.branch,
      preferredDate: parsed.data.preferredDate,
      name: parsed.data.name,
      phone,
      email: parsed.data.email || null,
      pagePath,
    },
  };
}

/** The honeypot field: people never see it, so anything in it was typed by a script. */
export function isHoneypotFilled(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const value = (body as { website?: unknown }).website;
  if (value === undefined || value === null) return false;
  return typeof value !== 'string' || value.trim().length > 0;
}

/** Minutes in which the same phone, type, branch and date count as one request. */
export const DUPLICATE_WINDOW_MINUTES = 10;

// ---------------- Admin: list and update ----------------

export const adminListQuery = z.object({
  status: z.enum(CONSULTATION_STATUSES).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const STAFF_NOTE_MAX = 1000;

export const adminPatchInput = z
  .object({
    status: z.enum(CONSULTATION_STATUSES).optional(),
    // An empty note clears it.
    staffNote: z
      .string()
      .trim()
      .max(STAFF_NOTE_MAX)
      .transform((s) => (s.length ? s : null))
      .nullable()
      .optional(),
  })
  .refine((v) => v.status !== undefined || v.staffNote !== undefined, { message: 'nothing to change' });

/** `%term%` for ILIKE, with the wildcard characters in `term` escaped. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
}

export type ConsultationSearch =
  /** Match the stored phone number. */
  | { kind: 'phone'; pattern: string }
  /** Match name, email, branch or reference, case-insensitive. */
  | { kind: 'text'; pattern: string };

/**
 * What the one admin search box means. Spaces, `+`, `-` and brackets are taken out; if digits
 * only are left, and at least 3, it is a phone search. Anything else is a text search for the
 * words as typed. Null when there is nothing to search for.
 */
export function parseSearch(q: string | undefined | null): ConsultationSearch | null {
  const term = (q ?? '').trim();
  if (!term) return null;
  const compact = term.replace(/[\s+\-()[\]{}]/g, '');
  if (/^\d{3,}$/.test(compact)) {
    // Numbers are stored as +91XXXXXXXXXX, so a trunk `0` typed before a full number is dropped.
    const digits = compact.length === 11 && compact.startsWith('0') ? compact.slice(1) : compact;
    return { kind: 'phone', pattern: `%${digits}%` };
  }
  return { kind: 'text', pattern: likePattern(term) };
}
