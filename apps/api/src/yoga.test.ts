import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGE_DAYS,
  CHALLENGE_LEVELS,
  LESSON_WAIT_MS,
  challengeCalendar,
  challengeDayNumber,
  checkinInput,
  completeLessonInput,
  enrolInput,
  enrolmentUsable,
  extendAccess,
  accessWindow,
  isOpenRunConflict,
  lessonStates,
  quizAnswers,
  recommendLevel,
  startChallengeInput,
  verifyInput,
} from './lib/yoga';
import { lessonsPutInput, pricesPutInput, accessInput, canEndAccess, courseCreateInput, coursePatchInput, grantBase, groupActivePrices } from './lib/yoga-admin';
import { challengeView } from './lib/yoga-challenge';
import { learnerVisibleEnrolment } from './lib/yoga';
import { canComplete, lessonAccess, lessonPayload, toCourseSummary } from './routes/yoga';

/** Pure rules of the yoga courses and the 21-day challenge. */

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const NOW = new Date('2026-12-06T06:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ready = (dayNumber: number) => ({ dayNumber, status: 'ready' as const });
const soon = (dayNumber: number) => ({ dayNumber, status: 'coming_soon' as const });
const states = (r: ReturnType<typeof lessonStates>) => r.map((x) => x.state);

test('lessonStates: nothing completed opens day 1 and locks day 2', () => {
  const r = lessonStates([ready(1), ready(2)], [], NOW);
  assert.deepEqual(states(r), ['open', 'locked']);
  assert.ok(r.every((x) => x.opensAt === null));
});

test('lessonStates: the next lesson waits 20 hours after the last completion', () => {
  const at = ago(19 * HOUR);
  const r = lessonStates([ready(1), ready(2)], [{ dayNumber: 1, completedAt: at }], NOW);
  assert.deepEqual(states(r), ['done', 'waiting']);
  assert.equal(r[1]!.opensAt!.getTime(), at.getTime() + LESSON_WAIT_MS);
  assert.equal(r[0]!.opensAt, null);
  const r2 = lessonStates([ready(1), ready(2)], [{ dayNumber: 1, completedAt: ago(20 * HOUR) }], NOW);
  assert.deepEqual(states(r2), ['done', 'open']);
  assert.equal(r2[1]!.opensAt, null);
});

test('lessonStates: a coming_soon day never blocks', () => {
  const r = lessonStates([ready(1), soon(2), ready(3)], [{ dayNumber: 1, completedAt: ago(21 * HOUR) }], NOW);
  assert.deepEqual(states(r), ['done', 'coming_soon', 'open']);
});

test('lessonStates: only coming_soon lessons means nothing opens', () => {
  assert.deepEqual(states(lessonStates([soon(1), soon(2)], [], NOW)), ['coming_soon', 'coming_soon']);
});

test('lessonStates: later lessons stay locked, input order is irrelevant, unknown completions ignored', () => {
  const r = lessonStates(
    [ready(3), ready(1), ready(2)],
    [{ dayNumber: 1, completedAt: ago(30 * HOUR) }, { dayNumber: 9, completedAt: ago(HOUR) }],
    NOW,
  );
  assert.deepEqual(r.map((x) => x.dayNumber), [1, 2, 3]);
  assert.deepEqual(states(r), ['done', 'open', 'locked']);
});

test('enrolmentUsable', () => {
  assert.equal(enrolmentUsable({ status: 'pending', endsAt: new Date(NOW.getTime() + DAY) }, NOW), false);
  assert.equal(enrolmentUsable({ status: 'active', endsAt: new Date(NOW.getTime() - 1000) }, NOW), false);
  assert.equal(enrolmentUsable({ status: 'active', endsAt: new Date(NOW.getTime() + DAY) }, NOW), true);
});

test('extendAccess', () => {
  const a = extendAccess(null, 30, NOW);
  assert.equal(a.startsAt.getTime(), NOW.getTime());
  assert.equal(a.endsAt.getTime(), NOW.getTime() + 30 * DAY);
  const b = extendAccess(new Date(NOW.getTime() + 10 * DAY), 30, NOW);
  assert.equal(b.endsAt.getTime(), NOW.getTime() + 40 * DAY);
  const c = extendAccess(new Date(NOW.getTime() - 5 * DAY), 30, NOW);
  assert.equal(c.startsAt.getTime(), NOW.getTime());
  assert.equal(c.endsAt.getTime(), NOW.getTime() + 30 * DAY);
});

test('challengeDayNumber uses India time, not the machine zone', () => {
  assert.equal(challengeDayNumber('2026-12-06', new Date('2026-12-06T18:29:00Z')), 1);
  assert.equal(challengeDayNumber('2026-12-06', new Date('2026-12-06T18:31:00Z')), 2);
  assert.equal(challengeDayNumber('2026-12-06', new Date('2026-12-27T00:00:00Z')), 22);
});

test('challengeCalendar marks completed, skipped, today and upcoming', () => {
  const now = new Date('2026-12-09T06:00:00Z'); // day 4 when started 6 Dec
  const cal = challengeCalendar('2026-12-06', [1, 3], now);
  assert.equal(cal.length, CHALLENGE_DAYS);
  assert.deepEqual(cal.map((d) => d.dayNumber), Array.from({ length: 21 }, (_, i) => i + 1));
  const at = (n: number) => cal[n - 1]!.state;
  assert.equal(at(1), 'completed');
  assert.equal(at(2), 'skipped');
  assert.equal(at(3), 'completed');
  assert.equal(at(4), 'today');
  assert.equal(at(5), 'upcoming');
  assert.equal(at(21), 'upcoming');
});

test('challengeCalendar: today checked in is completed; after day 21 nothing is today or upcoming', () => {
  const now = new Date('2026-12-09T06:00:00Z');
  assert.equal(challengeCalendar('2026-12-06', [4], now)[3]!.state, 'completed');
  const late = challengeCalendar('2026-12-06', [1, 21], new Date('2027-02-01T06:00:00Z'));
  assert.equal(late.length, 21);
  assert.ok(late.every((d) => d.state === 'completed' || d.state === 'skipped'));
  assert.equal(late[0]!.state, 'completed');
  assert.equal(late[1]!.state, 'skipped');
});

// Quiz positions: experience 0 Complete beginner, 1 Tried a few classes, 2 Occasional, 3 Regular;
// time 0 15-20, 1 20-30, 2 30-45, 3 45+.
test('recommendLevel follows the recorded rule, first match wins', () => {
  assert.equal(recommendLevel({ experience: 0, time: 2 }), 'seedling');
  assert.equal(recommendLevel({ experience: 2, time: 0 }), 'seedling');
  assert.equal(recommendLevel({ experience: 1, time: 2 }), 'sapling');
  assert.equal(recommendLevel({ experience: 2, time: 1 }), 'sapling');
  assert.equal(recommendLevel({ experience: 3, time: 2 }), 'phoenix');
  assert.equal(recommendLevel({ experience: 2, time: 3 }), 'phoenix');
  assert.equal(recommendLevel({ experience: 2, time: 2 }), 'warrior');
});

test('recommendLevel: earlier branches win over later ones', () => {
  assert.equal(recommendLevel({ experience: 3, time: 0 }), 'seedling'); // phoenix vs seedling
  assert.equal(recommendLevel({ experience: 1, time: 0 }), 'seedling'); // sapling vs seedling
  assert.equal(recommendLevel({ experience: 3, time: 1 }), 'sapling'); // phoenix vs sapling
  assert.equal(recommendLevel({ experience: 0, time: 3 }), 'seedling');
});

test('recommendLevel: missing answers fall back to warrior', () => {
  assert.equal(recommendLevel({}), 'warrior');
  assert.equal(recommendLevel({ concern: 0, goal: 1 }), 'warrior');
  assert.equal(recommendLevel({ experience: 2 }), 'warrior');
  assert.ok((CHALLENGE_LEVELS as readonly string[]).includes(recommendLevel({})));
});

test('completeLessonInput, enrolInput, verifyInput', () => {
  assert.equal(completeLessonInput.safeParse({}).success, true);
  assert.equal(completeLessonInput.safeParse({ watched: true }).success, true);
  assert.equal(completeLessonInput.safeParse({ watched: 'yes' }).success, false);
  assert.equal(completeLessonInput.safeParse({ extra: 1 }).success, false);

  const id = '3f8c1d52-7a6e-4b1c-9d0e-2a5b6c7d8e9f';
  assert.equal(enrolInput.safeParse({ priceOptionId: id }).success, true);
  assert.equal(enrolInput.safeParse({ priceOptionId: 'nope' }).success, false);
  assert.equal(enrolInput.safeParse({ priceOptionId: id, x: 1 }).success, false);

  const v = { paymentId: id, razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' };
  assert.equal(verifyInput.safeParse(v).success, true);
  assert.equal(verifyInput.safeParse({ ...v, razorpayOrderId: '' }).success, false);
  assert.equal(verifyInput.safeParse({ ...v, razorpayOrderId: 'x'.repeat(65) }).success, false);
  assert.equal(verifyInput.safeParse({ ...v, razorpaySignature: 'x'.repeat(257) }).success, false);
  assert.equal(verifyInput.safeParse({ ...v, extra: 1 }).success, false);
});

test('startChallengeInput', () => {
  assert.equal(startChallengeInput.safeParse({ level: 'warrior' }).success, true);
  assert.equal(startChallengeInput.safeParse({ level: 'guru' }).success, false);
  assert.equal(startChallengeInput.safeParse({}).success, false);
});

test('startChallengeInput: quiz answers and other unknown keys are stripped, never kept', () => {
  const parsed = startChallengeInput.safeParse({ level: 'warrior', quizAnswers: { experience: 2 }, other: 1 });
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data, { level: 'warrior' });
  // Even an answer the recommend route would refuse does not fail the start: it is dropped unread.
  assert.equal(startChallengeInput.safeParse({ level: 'warrior', quizAnswers: { a: 21 } }).success, true);
});

test('quizAnswers (recommend only): bounded indexes, at most 10 answers', () => {
  assert.equal(quizAnswers.safeParse({ experience: 2 }).success, true);
  assert.equal(quizAnswers.safeParse({ a: 21 }).success, false);
  assert.equal(quizAnswers.safeParse({ a: -1 }).success, false);
  assert.equal(quizAnswers.safeParse({ a: 1.5 }).success, false);
  const eleven = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`q${i}`, 0]));
  assert.equal(quizAnswers.safeParse(eleven).success, false);
});

test('checkinInput', () => {
  const ok = { mood: 3, energy: 4, waterGlasses: 8, sleepHours: 7.5 };
  assert.equal(checkinInput.safeParse(ok).success, true);
  assert.equal(checkinInput.safeParse({ ...ok, dietNote: '  light dinner ' }).data?.dietNote, 'light dinner');
  assert.equal(checkinInput.safeParse({ ...ok, mood: 0 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, mood: 6 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, energy: 0 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, energy: 6 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, waterGlasses: -1 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, waterGlasses: 21 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, waterGlasses: 20, sleepHours: 24 }).success, true);
  assert.equal(checkinInput.safeParse({ ...ok, sleepHours: 25 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, sleepHours: -1 }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, dietNote: 'x'.repeat(500) }).success, true);
  assert.equal(checkinInput.safeParse({ ...ok, dietNote: 'x'.repeat(501) }).success, false);
  assert.equal(checkinInput.safeParse({ ...ok, extra: 1 }).success, false);
});

// ---- Course API helpers (routes/yoga.ts) ----

const course = {
  slug: 'hatha',
  title: 'Hatha',
  subtitle: null,
  description: 'd',
  keywords: 'k',
  lengthDays: 21 as number | null,
  status: 'live',
};
const price = (amount: number, accessDays: number, isActive = true) => ({ amount, accessDays, isActive });

test('toCourseSummary: live course with a ready lesson and an active price is enrollable', () => {
  const s = toCourseSummary(course, [{ status: 'ready' }, { status: 'coming_soon' }], [price(99900, 90)]);
  assert.equal(s.enrollable, true);
  assert.deepEqual(s.priceFrom, { amount: 99900, accessDays: 90 });
  assert.equal(s.lengthDays, 21);
  assert.equal('id' in s, false);
});

test('toCourseSummary: zero ready lessons is not enrollable', () => {
  assert.equal(toCourseSummary(course, [{ status: 'coming_soon' }], [price(100, 30)]).enrollable, false);
  assert.equal(toCourseSummary(course, [], [price(100, 30)]).enrollable, false);
});

test('toCourseSummary: coming_soon course, or no active price, is not enrollable', () => {
  assert.equal(toCourseSummary({ ...course, status: 'coming_soon' }, [{ status: 'ready' }], [price(100, 30)]).enrollable, false);
  const none = toCourseSummary(course, [{ status: 'ready' }], [price(100, 30, false)]);
  assert.equal(none.enrollable, false);
  assert.equal(none.priceFrom, null);
});

test('toCourseSummary: priceFrom is the cheapest active option; null length passes through', () => {
  const s = toCourseSummary(
    { ...course, lengthDays: null },
    [{ status: 'ready' }],
    [price(50000, 30), price(20000, 7, false), price(30000, 60), price(40000, 90)],
  );
  assert.deepEqual(s.priceFrom, { amount: 30000, accessDays: 60 });
  assert.equal(s.lengthDays, null);
});

const lesson = { dayNumber: 2, title: 'Day 2', videoProvider: 'vimeo', videoRef: 'abc' };

test('lessonPayload: video only when videos are on and the lesson has a ref', () => {
  assert.deepEqual(lessonPayload(lesson, 'open', true), {
    dayNumber: 2,
    title: 'Day 2',
    state: 'open',
    video: { provider: 'vimeo', ref: 'abc' },
  });
  assert.equal(lessonPayload(lesson, 'open', false).video, null);
  assert.equal(lessonPayload({ ...lesson, videoRef: null }, 'open', true).video, null);
  assert.equal(lessonPayload({ ...lesson, videoProvider: null }, 'open', true).video, null);
});

test('lessonAccess: no enrolment or an expired one is no_access, even with progress', () => {
  assert.equal(lessonAccess(null, 'open', NOW), 'no_access');
  const expired = { status: 'active', endsAt: ago(DAY) };
  assert.equal(lessonAccess(expired, 'done', NOW), 'no_access');
  assert.equal(lessonAccess({ status: 'pending', endsAt: null }, 'open', NOW), 'no_access');
  assert.equal(lessonAccess({ status: 'cancelled', endsAt: new Date(NOW.getTime() + DAY) }, 'open', NOW), 'no_access');
});

test('lessonAccess: usable enrolment opens open/done days and locks the rest', () => {
  const live = { status: 'active', endsAt: new Date(NOW.getTime() + DAY) };
  assert.equal(lessonAccess(live, 'open', NOW), 'ok');
  assert.equal(lessonAccess(live, 'done', NOW), 'ok');
  for (const st of ['waiting', 'locked', 'coming_soon'] as const) assert.equal(lessonAccess(live, st, NOW), 'locked');
});

test('canComplete', () => {
  const base = { state: 'open' as const, hasVideo: true, videosEnabled: true, watched: true };
  assert.equal(canComplete(base), 'ok');
  assert.equal(canComplete({ ...base, watched: false }), 'watch_required');
  assert.equal(canComplete({ ...base, watched: undefined }), 'watch_required');
  assert.equal(canComplete({ ...base, hasVideo: false, watched: undefined }), 'ok');
  assert.equal(canComplete({ ...base, videosEnabled: false, watched: undefined }), 'ok');
  assert.equal(canComplete({ ...base, state: 'done', watched: undefined }), 'already_done');
  for (const state of ['waiting', 'locked', 'coming_soon'] as const) {
    assert.equal(canComplete({ ...base, state }), 'locked');
  }
});

test('challengeView: no run gives an empty view', () => {
  assert.deepEqual(challengeView(null, [], NOW), { run: null, today: null, calendar: [] });
});

test('challengeView: a running challenge shows today and the calendar', () => {
  const run = { id: 'r1', level: 'sapling', startedOn: '2026-12-04' };
  const v = challengeView(run, [{ dayNumber: 1 }, { dayNumber: 2 }], NOW);
  assert.deepEqual(v.run, { id: 'r1', level: 'sapling', startedOn: '2026-12-04', finished: false });
  assert.equal(v.today, 3);
  assert.equal(v.calendar.length, CHALLENGE_DAYS);
  assert.deepEqual(
    v.calendar.slice(0, 4).map((d) => d.state),
    ['completed', 'completed', 'today', 'upcoming'],
  );
});

test('challengeView: 25 days after the start the challenge is finished', () => {
  const run = { id: 'r1', level: 'warrior', startedOn: '2026-11-11' };
  const v = challengeView(run, [{ dayNumber: 1 }], NOW);
  assert.equal(v.run?.finished, true);
  assert.equal(v.today, null);
  assert.equal(v.calendar.length, CHALLENGE_DAYS);
});

test('challengeView: day 21 is still open, day 22 is finished', () => {
  const run = { id: 'r1', level: 'warrior', startedOn: '2026-11-16' };
  const v21 = challengeView(run, [], NOW);
  assert.equal(v21.today, 21);
  assert.equal(v21.run?.finished, false);
  const v22 = challengeView(run, [], new Date(NOW.getTime() + DAY));
  assert.equal(v22.today, null);
  assert.equal(v22.run?.finished, true);
});

// ---- Admin request bodies ----

const adminLesson = (dayNumber: number) => ({ dayNumber, status: 'ready' as const, videoProvider: 'vimeo', videoRef: String(dayNumber) });

test('lessonsPutInput accepts unique day numbers from 1', () => {
  assert.equal(lessonsPutInput.safeParse({ lessons: [adminLesson(1), adminLesson(2)] }).success, true);
});
test('lessonsPutInput rejects duplicate day numbers and day 0', () => {
  assert.equal(lessonsPutInput.safeParse({ lessons: [adminLesson(1), adminLesson(1)] }).success, false);
  assert.equal(lessonsPutInput.safeParse({ lessons: [adminLesson(0)] }).success, false);
});

const option = (amount: number) => ({ label: '3 months', amount, accessDays: 90, isActive: true });

test('pricesPutInput accepts 100 paise and rejects 99 and non-integers', () => {
  assert.equal(pricesPutInput.safeParse({ options: [option(100)] }).success, true);
  assert.equal(pricesPutInput.safeParse({ options: [option(99)] }).success, false);
  assert.equal(pricesPutInput.safeParse({ options: [option(199.5)] }).success, false);
});

test('accessInput bounds days and requires a reason', () => {
  assert.equal(accessInput.safeParse({ action: 'grant', days: 30, reason: 'goodwill' }).success, true);
  assert.equal(accessInput.safeParse({ action: 'grant', days: 0, reason: 'x' }).success, false);
  assert.equal(accessInput.safeParse({ action: 'grant', days: 3651, reason: 'x' }).success, false);
  assert.equal(accessInput.safeParse({ action: 'grant', days: 5, reason: '  ' }).success, false);
  assert.equal(accessInput.safeParse({ action: 'end', reason: 'refunded' }).success, true);
  assert.equal(accessInput.safeParse({ action: 'end' }).success, false);
});

test('course bodies: create needs a slug and category, patch cannot be empty', () => {
  assert.equal(courseCreateInput.safeParse({ slug: 'a-b', title: 'T', categoryId: '3f2b8c1e-1111-4222-8333-444455556666' }).success, true);
  assert.equal(courseCreateInput.safeParse({ slug: 'Bad Slug', title: 'T', categoryId: '3f2b8c1e-1111-4222-8333-444455556666' }).success, false);
  assert.equal(coursePatchInput.safeParse({}).success, false);
});

test('grantWindow keeps the start while access runs and extends from the end', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  const start = new Date('2026-12-01T00:00:00Z');
  const end = new Date('2026-12-20T00:00:00Z');
  const running = accessWindow({ startsAt: start, endsAt: end }, 10, now);
  assert.equal(running.startsAt.getTime(), start.getTime());
  assert.equal(running.endsAt.toISOString(), '2026-12-30T00:00:00.000Z');
  const lapsed = accessWindow({ startsAt: start, endsAt: new Date('2026-12-05T00:00:00Z') }, 10, now);
  assert.equal(lapsed.startsAt.getTime(), now.getTime());
  assert.equal(lapsed.endsAt.toISOString(), '2026-12-20T00:00:00.000Z');
});

test('grant on a cancelled enrolment with a future end starts a fresh window from now', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  const cancelled = { status: 'cancelled', startsAt: new Date('2026-12-01T00:00:00Z'), endsAt: new Date('2026-12-20T00:00:00Z') };
  const w = accessWindow(grantBase(cancelled), 10, now);
  assert.equal(w.startsAt.getTime(), now.getTime());
  assert.equal(w.endsAt.toISOString(), '2026-12-20T00:00:00.000Z');
  const active = accessWindow(grantBase({ ...cancelled, status: 'active' }), 10, now);
  assert.equal(active.endsAt.toISOString(), '2026-12-30T00:00:00.000Z');
});

test('lessonsPutInput: a ready lesson needs both video fields, coming_soon needs neither', () => {
  const ready = { dayNumber: 1, status: 'ready' as const };
  assert.equal(lessonsPutInput.safeParse({ lessons: [ready] }).success, false);
  assert.equal(lessonsPutInput.safeParse({ lessons: [{ ...ready, videoProvider: 'vimeo' }] }).success, false);
  assert.equal(lessonsPutInput.safeParse({ lessons: [{ ...ready, videoProvider: 'vimeo', videoRef: '123' }] }).success, true);
  assert.equal(lessonsPutInput.safeParse({ lessons: [{ dayNumber: 1, status: 'coming_soon' }] }).success, true);
});

test('groupActivePrices keeps active options per course in the given order', () => {
  const m = groupActivePrices([
    { courseId: 'a', label: 'Month', amount: 199900, accessDays: 30, isActive: true },
    { courseId: 'a', label: 'Old', amount: 100, accessDays: 30, isActive: false },
    { courseId: 'a', label: 'Year', amount: 999900, accessDays: 365, isActive: true },
    { courseId: 'b', label: 'Month', amount: 50000, accessDays: 30, isActive: true },
  ]);
  assert.deepEqual(m.get('a'), [
    { label: 'Month', amount: 199900, accessDays: 30 },
    { label: 'Year', amount: 999900, accessDays: 365 },
  ]);
  assert.equal(m.get('c'), undefined);
});

test('learnerVisibleEnrolment: a pending enrolment is none; active, expired and cancelled rows stay visible', () => {
  assert.equal(learnerVisibleEnrolment(null), null);
  assert.equal(learnerVisibleEnrolment(undefined), null);
  assert.equal(learnerVisibleEnrolment({ status: 'pending', endsAt: null }), null);
  const active = { status: 'active', endsAt: new Date(NOW.getTime() + DAY) };
  assert.equal(learnerVisibleEnrolment(active), active);
  const expired = { status: 'active', endsAt: new Date(NOW.getTime() - DAY) };
  assert.equal(learnerVisibleEnrolment(expired), expired);
  const cancelled = { status: 'cancelled', endsAt: null };
  assert.equal(learnerVisibleEnrolment(cancelled), cancelled);
});

test('canEndAccess: a pending (unpaid) enrolment has nothing to end', () => {
  assert.equal(canEndAccess({ status: 'pending' }), false);
  for (const status of ['active', 'cancelled', 'expired']) assert.equal(canEndAccess({ status }), true);
});

test('isOpenRunConflict: 23505 from the one-open-run index, directly or on cause', () => {
  assert.equal(isOpenRunConflict(Object.assign(new Error('duplicate key'), { code: '23505' })), true);
  assert.equal(
    isOpenRunConflict(new Error('Failed query', { cause: { code: '23505', constraint_name: 'yoga_challenge_runs_one_open_uq' } })),
    true,
  );
});
test('isOpenRunConflict: another constraint, another code or a non-error is not', () => {
  assert.equal(isOpenRunConflict(Object.assign(new Error('dup'), { code: '23505', constraint_name: 'other_uq' })), false);
  assert.equal(isOpenRunConflict(Object.assign(new Error('fk'), { code: '23503' })), false);
  assert.equal(isOpenRunConflict(new Error('boom')), false);
  assert.equal(isOpenRunConflict(undefined), false);
  assert.equal(isOpenRunConflict('23505'), false);
});
