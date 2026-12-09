/**
 * Yoga courses and the 21-day challenge: the pure rules and request bodies. No database, no
 * Fastify; unit-tested in src/yoga.test.ts. The routes build on these.
 *
 * Tracker and quiz answers are health data: nothing here logs them.
 */
import { z } from 'zod';
import { istDate } from './appointments';

export const LESSON_WAIT_MS = 20 * 60 * 60_000;
export const CHALLENGE_DAYS = 21;
export const CHALLENGE_LEVELS = ['seedling', 'sapling', 'warrior', 'phoenix'] as const;
export type ChallengeLevel = (typeof CHALLENGE_LEVELS)[number];

const DAY_MS = 24 * 60 * 60_000;

// ---- Course lessons ----

export type LessonState = 'done' | 'open' | 'waiting' | 'locked' | 'coming_soon';

/**
 * The state of every lesson for one learner. Lessons go in order; each ready lesson opens
 * LESSON_WAIT_MS after the nearest earlier completed ready lesson. A coming_soon lesson never
 * blocks the ones after it. Completions for days that are not lessons are ignored.
 */
export function lessonStates(
  lessons: { dayNumber: number; status: 'ready' | 'coming_soon' }[],
  completed: { dayNumber: number; completedAt: Date }[],
  now: Date,
): { dayNumber: number; state: LessonState; opensAt: Date | null }[] {
  const completedAt = new Map(completed.map((c) => [c.dayNumber, c.completedAt]));
  const sorted = [...lessons].sort((a, b) => a.dayNumber - b.dayNumber);
  const out: { dayNumber: number; state: LessonState; opensAt: Date | null }[] = [];
  let lastCompletedAt: Date | null = null; // nearest earlier completed ready lesson
  let frontierSeen = false; // the first not-completed ready lesson has been placed
  for (const lesson of sorted) {
    const { dayNumber } = lesson;
    if (lesson.status === 'coming_soon') {
      out.push({ dayNumber, state: 'coming_soon', opensAt: null });
      continue;
    }
    const done = completedAt.get(dayNumber);
    if (done) {
      lastCompletedAt = done;
      out.push({ dayNumber, state: 'done', opensAt: null });
      continue;
    }
    if (frontierSeen) {
      out.push({ dayNumber, state: 'locked', opensAt: null });
      continue;
    }
    frontierSeen = true;
    const opensAt = lastCompletedAt ? new Date(lastCompletedAt.getTime() + LESSON_WAIT_MS) : null;
    if (opensAt && now.getTime() < opensAt.getTime()) {
      out.push({ dayNumber, state: 'waiting', opensAt });
    } else {
      out.push({ dayNumber, state: 'open', opensAt: null });
    }
  }
  return out;
}

// ---- Enrolments ----

export function enrolmentUsable(e: { status: string; endsAt: Date | null }, now: Date): boolean {
  return e.status === 'active' && e.endsAt !== null && e.endsAt.getTime() > now.getTime();
}

/**
 * What the learner routes may see of an enrolment row: a `pending` one (payment started, never finished) is
 * not an enrolment yet, so it is treated as none. Payment code reads the row itself and is not affected.
 */
export function learnerVisibleEnrolment<T extends { status: string }>(row: T | null | undefined): T | null {
  return row && row.status !== 'pending' ? row : null;
}

/** A purchase adds days to the end of unexpired access; otherwise it starts now. */
export function extendAccess(
  currentEndsAt: Date | null,
  accessDays: number,
  now: Date,
): { startsAt: Date; endsAt: Date } {
  const base = currentEndsAt && currentEndsAt.getTime() > now.getTime() ? currentEndsAt : now;
  return { startsAt: now, endsAt: new Date(base.getTime() + accessDays * DAY_MS) };
}

/**
 * The access window after a purchase. The end moves by extendAccess (added to unexpired access,
 * else counted from now). The start is kept while the access is still running, so topping up does
 * not rewrite when the learner began.
 */
export function accessWindow(
  current: { startsAt: Date | null; endsAt: Date | null },
  accessDays: number,
  now: Date,
): { startsAt: Date; endsAt: Date } {
  const next = extendAccess(current.endsAt, accessDays, now);
  const running = current.startsAt !== null && current.endsAt !== null && current.endsAt.getTime() > now.getTime();
  return { startsAt: running ? current.startsAt! : next.startsAt, endsAt: next.endsAt };
}

// ---- Challenge ----

/** Day of the challenge in India today, 1-based. It can exceed CHALLENGE_DAYS. */
export function challengeDayNumber(startedOn: string, now: Date): number {
  const days = (Date.parse(`${istDate(now)}T00:00:00Z`) - Date.parse(`${startedOn}T00:00:00Z`)) / DAY_MS;
  return Math.round(days) + 1;
}

export type ChallengeDayState = 'completed' | 'today' | 'skipped' | 'upcoming';

export function challengeCalendar(
  startedOn: string,
  checkedInDays: number[],
  now: Date,
): { dayNumber: number; state: ChallengeDayState }[] {
  const today = challengeDayNumber(startedOn, now);
  const checked = new Set(checkedInDays);
  return Array.from({ length: CHALLENGE_DAYS }, (_, i) => {
    const dayNumber = i + 1;
    let state: ChallengeDayState;
    if (checked.has(dayNumber)) state = 'completed';
    else if (dayNumber < today) state = 'skipped';
    else if (dayNumber === today) state = 'today';
    else state = 'upcoming';
    return { dayNumber, state };
  });
}

/**
 * Quiz question ids and option positions from tooling/yoga-import/data/challenge.json (`quiz`).
 * An answer is the 0-based index of the chosen option.
 *   experience: 0 Complete beginner, 1 Tried a few classes, 2 Occasional practitioner, 3 Regular practitioner
 *   time:       0 15-20 mins, 1 20-30 mins, 2 30-45 mins, 3 45+ mins
 */
const Q_EXPERIENCE = 'experience';
const Q_TIME = 'time';

/**
 * The rule in challenge.json (`recommend`), first match wins: seedling if experience is "Complete
 * beginner" or time is "15-20 mins"; then sapling if experience is "Tried a few classes" or time
 * is "20-30 mins"; then phoenix if experience is "Regular practitioner" or time is "45+ mins";
 * otherwise (including unanswered) warrior.
 */
export function recommendLevel(answers: Record<string, number>): ChallengeLevel {
  const experience = answers[Q_EXPERIENCE];
  const time = answers[Q_TIME];
  if (experience === 0 || time === 0) return 'seedling';
  if (experience === 1 || time === 1) return 'sapling';
  if (experience === 3 || time === 3) return 'phoenix';
  return 'warrior';
}

// ---- Request bodies ----

export const completeLessonInput = z.object({ watched: z.boolean().optional() }).strict();

export const enrolInput = z.object({ priceOptionId: z.string().uuid() }).strict();

export const verifyInput = z
  .object({
    paymentId: z.string().uuid(),
    razorpayOrderId: z.string().min(1).max(64),
    razorpayPaymentId: z.string().min(1).max(64),
    razorpaySignature: z.string().min(1).max(256),
  })
  .strict();

/** Quiz answers: question id to 0-based option index. Health data; never logged. */
export const quizAnswers = z
  .record(z.string(), z.number().int().min(0).max(20))
  .refine((r) => Object.keys(r).length <= 10, { message: 'at most 10 answers' });

/**
 * Starting a run takes the level only. Quiz answers are not stored: a client that still sends `quizAnswers` (or any
 * other key) has it stripped, not refused.
 */
export const startChallengeInput = z.object({
  level: z.enum(CHALLENGE_LEVELS),
});

/** The partial unique index that allows one open challenge run per customer (schema-yoga.ts, migration 0012). */
export const OPEN_RUN_INDEX = 'yoga_challenge_runs_one_open_uq';

/**
 * A unique violation (`23505`) from the one-open-run index: another start won the race. When the driver names the
 * constraint it must be that index. Drizzle wraps the driver error, so the fields may sit on `cause`.
 */
export function isOpenRunConflict(err: unknown): boolean {
  if (err == null || typeof err !== 'object') return false;
  type PgErr = { code?: unknown; constraint_name?: unknown };
  const e = err as PgErr & { cause?: PgErr | null };
  if ((e.code ?? e.cause?.code) !== '23505') return false;
  const name = e.constraint_name ?? e.cause?.constraint_name;
  return name === undefined || name === OPEN_RUN_INDEX;
}

export const checkinInput = z
  .object({
    mood: z.number().int().min(1).max(5),
    energy: z.number().int().min(1).max(5),
    waterGlasses: z.number().int().min(0).max(20),
    sleepHours: z.number().min(0).max(24),
    dietNote: z.string().trim().max(500).optional(),
  })
  .strict();
