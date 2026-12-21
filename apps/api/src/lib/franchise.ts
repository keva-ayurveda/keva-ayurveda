/**
 * Franchise applications (client module, see FRANCHISE.md): the website's franchise application form,
 * stored in its own table (`franchise_applications`) and read by staff in Admin → Franchise enquiries.
 *
 * This file holds the pure parts, unit-tested without a database (src/franchise.test.ts): the form's body,
 * the admin's list query and its patch.
 */
import { z } from 'zod';
import { normalizePhone } from './phone';

export const FRANCHISE_STATUSES = ['new', 'contacted', 'closed'] as const;
export type FranchiseStatus = (typeof FRANCHISE_STATUSES)[number];

/** Youngest applicant the form takes. */
export const FRANCHISE_MIN_AGE = 18;
/** Longest search term the admin list takes. */
export const FRANCHISE_SEARCH_MAX = 80;

const NAME_RE = /^[\p{L}][\p{L}\p{M} .'-]{1,79}$/u;
const PLACE_RE = /^[\p{L}][\p{L}\p{M} .&'()-]{1,59}$/u;
const INDIA_PIN_RE = /^[1-9]\d{5}$/;
const POSTCODE_RE = /^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/;

const isIndia = (country: string) => country.trim().toLowerCase() === 'india';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const longAnswer = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .transform((v) => (v ? v : undefined));

/** A real calendar date, YYYY-MM-DD. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
  }, 'not a real date');

/** Whole years between a YYYY-MM-DD birth date and `now` (UTC is close enough for an age check). */
export function ageOn(dateOfBirth: string, now: Date): number {
  const [y, m, d] = dateOfBirth.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age -= 1;
  return age;
}

/**
 * The application form's body. `website` is a honeypot, as on the booking form. `consent` must be true:
 * the applicant agrees to be contacted. Mirrors the form's own rules
 * (apps/storefront/src/lib/franchise-application.ts): keep the two in step.
 */
export function franchiseApplicationSchema(now: Date = new Date()) {
  return z
    .object({
      name: z.string().trim().regex(NAME_RE),
      dateOfBirth: isoDate.refine((d) => {
        const age = ageOn(d, now);
        return age >= FRANCHISE_MIN_AGE && age <= 100;
      }, `applicant must be ${FRANCHISE_MIN_AGE} or older`),
      education: text(2, 100),
      occupation: text(2, 100),
      phone: z
        .string()
        .trim()
        .max(32)
        .transform((v, ctx) => {
          const normalized = normalizePhone(v);
          if (!normalized) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'not a valid phone number' });
            return z.NEVER;
          }
          return normalized;
        }),
      email: z.string().trim().toLowerCase().email().max(254),
      addressLine1: text(3, 120),
      addressLine2: z
        .string()
        .trim()
        .max(120)
        .optional()
        .transform((v) => (v ? v : undefined)),
      city: z.string().trim().regex(PLACE_RE),
      state: z.string().trim().regex(PLACE_RE),
      country: z.string().trim().regex(PLACE_RE),
      pinCode: z.string().trim().max(10),
      heardFrom: longAnswer,
      businessBackground: longAnswer,
      turnover: longAnswer,
      investmentCapacity: longAnswer,
      reason: longAnswer,
      dedicatedPerson: longAnswer,
      consent: z.literal(true),
      website: z.literal('').optional(),
    })
    .strict()
    .superRefine((v, ctx) => {
      // Six digits in India; any ordinary postcode elsewhere.
      if (!(isIndia(v.country) ? INDIA_PIN_RE : POSTCODE_RE).test(v.pinCode)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pinCode'], message: 'not a valid postcode' });
      }
    });
}

export type FranchiseApplication = z.output<ReturnType<typeof franchiseApplicationSchema>>;

export type FranchiseApplicationParse =
  | { kind: 'ok'; data: FranchiseApplication }
  | { kind: 'honeypot' }
  | { kind: 'invalid'; fields: string[] };

/** Read an application. A filled honeypot is recognised first, so a bot learns nothing and nothing is stored. */
export function parseFranchiseApplication(body: unknown, now: Date = new Date()): FranchiseApplicationParse {
  if (body && typeof body === 'object') {
    const trap = (body as { website?: unknown }).website;
    if (trap !== undefined && trap !== null && trap !== '') return { kind: 'honeypot' };
  }
  const parsed = franchiseApplicationSchema(now).safeParse(body);
  if (parsed.success) return { kind: 'ok', data: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'body')))];
  return { kind: 'invalid', fields };
}

/** The six business questions as stored in `answers`: answered ones only. */
export function franchiseAnswers(d: FranchiseApplication): Record<string, string> {
  const all = {
    heardFrom: d.heardFrom,
    businessBackground: d.businessBackground,
    turnover: d.turnover,
    investmentCapacity: d.investmentCapacity,
    reason: d.reason,
    dedicatedPerson: d.dedicatedPerson,
  };
  return Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => !!e[1]));
}

/** The table row for a parsed application (everything but id, status and the timestamps the table sets). */
export function franchiseRow(d: FranchiseApplication, now: Date = new Date()) {
  return {
    name: d.name,
    phone: d.phone,
    email: d.email,
    dateOfBirth: d.dateOfBirth,
    education: d.education,
    occupation: d.occupation,
    addressLine1: d.addressLine1,
    addressLine2: d.addressLine2 ?? null,
    city: d.city,
    state: d.state,
    country: d.country,
    pinCode: d.pinCode,
    answers: franchiseAnswers(d),
    consentAt: now,
  };
}

// ---- Admin (GET and PATCH /v1/admin/franchise-applications) ----

export const franchiseListQuery = z.object({
  /** Comma-separated statuses; unknown ones are dropped. */
  status: z.string().max(100).optional(),
  q: z.string().trim().max(FRANCHISE_SEARCH_MAX).optional(),
});

/** "new,closed" → the statuses that exist. */
export function franchiseStatusesOf(raw: string | undefined): FranchiseStatus[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is FranchiseStatus => (FRANCHISE_STATUSES as readonly string[]).includes(s));
}

export type FranchiseSearch = { kind: 'phone'; pattern: string } | { kind: 'text'; pattern: string };

/**
 * What the one admin search box means: three or more digits (spaces, +, - and brackets ignored) search the
 * phone; anything else searches name, email, city and state. Null when there is nothing to search for.
 */
export function parseFranchiseSearch(q: string | undefined | null): FranchiseSearch | null {
  const term = (q ?? '').trim();
  if (!term) return null;
  const like = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;
  let digits = term.replace(/[\s+\-()]/g, '');
  if (/^\d{3,}$/.test(digits)) {
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    return { kind: 'phone', pattern: like(digits) };
  }
  return { kind: 'text', pattern: like(term) };
}

export const franchisePatchSchema = z
  .object({
    status: z.enum(FRANCHISE_STATUSES).optional(),
    note: z.string().trim().max(2000).nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');
