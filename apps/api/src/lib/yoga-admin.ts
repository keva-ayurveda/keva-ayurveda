/**
 * Yoga admin request bodies and access rules (Keva-owned; see YOGA.md). No database, no Fastify,
 * so tests import this directly. Routes live in routes/admin-yoga.ts.
 */
import { z } from 'zod';
import { extendAccess } from './yoga';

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

export const enrolmentListQuery = z.object({
  q: z.string().trim().max(YOGA_SEARCH_MAX).optional(),
  courseId: z.string().uuid().optional(),
  status: z.enum(ENROLMENT_STATUSES).optional(),
});

export const runListQuery = z.object({ q: z.string().trim().max(YOGA_SEARCH_MAX).optional() });

/**
 * The access window after staff grant days. Same rule as a purchase (lib/yoga-payments.ts
 * accessWindow): the end moves from the current end while access is running, else from now; the
 * stored start is kept while access is running.
 */
export function grantWindow(
  current: { startsAt: Date | null; endsAt: Date | null },
  days: number,
  now: Date,
): { startsAt: Date; endsAt: Date } {
  const next = extendAccess(current.endsAt, days, now);
  const running = current.startsAt !== null && current.endsAt !== null && current.endsAt.getTime() > now.getTime();
  return { startsAt: running ? current.startsAt! : next.startsAt, endsAt: next.endsAt };
}
