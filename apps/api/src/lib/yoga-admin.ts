/**
 * Yoga admin request bodies and access rules (Keva-owned; see YOGA.md). No database, no Fastify,
 * so tests import this directly. Routes live in routes/admin-yoga.ts.
 */
import { z } from 'zod';

export const COURSE_STATUSES = ['live', 'coming_soon', 'hidden'] as const;
export const LESSON_STATUSES = ['ready', 'coming_soon'] as const;
export const ENROLMENT_STATUSES = ['pending', 'active', 'cancelled'] as const;
export const YOGA_SEARCH_MAX = 100;
export const ACCESS_DAYS_MAX = 3650;
export const REASON_MAX = 500;

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional();

const slug = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase letters, digits and hyphens');

const courseFields = {
  slug,
  title: text(160).min(1),
  subtitle: optionalText(300),
  description: optionalText(10_000),
  keywords: optionalText(500),
  lengthDays: z.number().int().min(1).max(3650).nullable().optional(),
  categoryId: z.string().uuid(),
  status: z.enum(COURSE_STATUSES),
  position: z.number().int().min(0).max(100_000),
};

export const courseCreateInput = z
  .object({ ...courseFields, status: courseFields.status.default('hidden'), position: courseFields.position.default(0) })
  .strict();

export const coursePatchInput = z
  .object(courseFields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');

export const lessonsPutInput = z
  .object({
    lessons: z
      .array(
        z
          .object({
            dayNumber: z.number().int().min(1).max(3650),
            title: optionalText(200),
            videoProvider: optionalText(40),
            videoRef: optionalText(500),
            status: z.enum(LESSON_STATUSES),
          })
          .strict(),
      )
      .max(400),
  })
  .strict()
  .refine((b) => new Set(b.lessons.map((l) => l.dayNumber)).size === b.lessons.length, {
    message: 'day numbers must be unique',
    path: ['lessons'],
  })
  .superRefine((b, ctx) => {
    b.lessons.forEach((x, i) => {
      if (x.status !== 'ready') return;
      for (const f of ['videoProvider', 'videoRef'] as const) {
        if (!x[f]) ctx.addIssue({ code: 'custom', message: 'a ready lesson needs a video', path: ['lessons', i, f] });
      }
    });
  });

export const pricesPutInput = z
  .object({
    options: z
      .array(
        z
          .object({
            id: z.string().uuid().optional(),
            label: text(80).min(1),
            /** Paise. */
            amount: z.number().int().min(100).max(100_000_000),
            accessDays: z.number().int().min(1).max(ACCESS_DAYS_MAX),
            isActive: z.boolean(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict()
  .refine(
    (b) => {
      const ids = b.options.map((o) => o.id).filter((i): i is string => !!i);
      return new Set(ids).size === ids.length;
    },
    { message: 'option ids must be unique', path: ['options'] },
  );

export const accessInput = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('grant'),
      days: z.number().int().min(1).max(ACCESS_DAYS_MAX),
      reason: text(REASON_MAX).min(1),
    })
    .strict(),
  z.object({ action: z.literal('end'), reason: text(REASON_MAX).min(1) }).strict(),
]);

/** Ending access only makes sense for an enrolment that has started; an unpaid `pending` one has nothing to end. */
export function canEndAccess(e: { status: string }): boolean {
  return e.status !== 'pending';
}

export const enrolmentListQuery = z.object({
  q: z.string().trim().max(YOGA_SEARCH_MAX).optional(),
  courseId: z.string().uuid().optional(),
  status: z.enum(ENROLMENT_STATUSES).optional(),
});

export const runListQuery = z.object({ q: z.string().trim().max(YOGA_SEARCH_MAX).optional() });

/** What a grant starts from: stored dates only while the enrolment is active, else a fresh window. */
export function grantBase(e: { status: string; startsAt: Date | null; endsAt: Date | null }) {
  return e.status === 'active' ? { startsAt: e.startsAt, endsAt: e.endsAt } : { startsAt: null, endsAt: null };
}

export interface ListedPrice {
  label: string;
  amount: number;
  accessDays: number;
}

/** Active options per course for the courses list, in the order given (the query orders by position). */
export function groupActivePrices(
  rows: { courseId: string; label: string; amount: number; accessDays: number; isActive: boolean }[],
): Map<string, ListedPrice[]> {
  const out = new Map<string, ListedPrice[]>();
  for (const r of rows) {
    if (!r.isActive) continue;
    const list = out.get(r.courseId) ?? [];
    list.push({ label: r.label, amount: r.amount, accessDays: r.accessDays });
    out.set(r.courseId, list);
  }
  return out;
}
