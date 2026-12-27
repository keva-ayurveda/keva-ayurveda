import { test } from 'node:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import assert from 'node:assert/strict';
import { CLAIM_GAP_MS, RETRY_GAPS_MIN, applyOutcome, aurevaPhone, canClaim, claimAndSend, claimWhere, nextAttemptAt } from './lib/yoga-aureva';
import { accessEnded, accessEndsAt, extendedEndsAt, renewable } from './lib/yoga-aureva-rules';
import type { AurevaResult } from './lib/aureva';

const now = new Date('2026-12-16T00:00:00Z');

test('nextAttemptAt: gaps 1,5,15,60,180,360,720 minutes then null', () => {
  assert.deepEqual([...RETRY_GAPS_MIN], [1, 5, 15, 60, 180, 360, 720]);
  [1, 5, 15, 60, 180, 360, 720].forEach((m, i) =>
    assert.equal(nextAttemptAt(i + 1, now)!.getTime(), now.getTime() + m * 60_000),
  );
  assert.equal(nextAttemptAt(8, now), null);
  assert.equal(nextAttemptAt(9, now), null);
});

test('aurevaPhone', () => {
  for (const raw of ['9876543210', '+91 98765 43210', '09876543210', '919876543210'])
    assert.equal(aurevaPhone(raw), '9876543210');
  assert.equal(aurevaPhone('+61 412 345 678'), '61412345678');
  assert.equal(aurevaPhone('abc'), null);
});

test('applyOutcome: first-attempt already_enrolled is flagged; later or manual is enrolled', () => {
  assert.equal(applyOutcome(1, { kind: 'already_enrolled' }, now).aurevaStatus, 'already_enrolled');
  assert.equal(applyOutcome(2, { kind: 'already_enrolled' }, now).aurevaStatus, 'enrolled');
  assert.equal(applyOutcome(1, { kind: 'already_enrolled' }, now, { manual: true }).aurevaStatus, 'enrolled');
});

test('applyOutcome: rejected fails with no next attempt; retry stays pending until attempt 8; manual retry fails', () => {
  const rej = applyOutcome(1, { kind: 'rejected', httpStatus: 400, reason: 'bad course' }, now);
  assert.equal(rej.aurevaStatus, 'failed');
  assert.equal(rej.aurevaError, 'bad course');
  assert.equal(rej.aurevaNextAttemptAt, null);

  const retry = { kind: 'retry', httpStatus: 503, reason: 'down' } as const;
  const p1 = applyOutcome(1, retry, now);
  assert.equal(p1.aurevaStatus, 'pending');
  assert.equal(p1.aurevaError, 'down');
  assert.equal(p1.aurevaNextAttemptAt!.getTime(), now.getTime() + 60_000);
  const p7 = applyOutcome(7, retry, now);
  assert.equal(p7.aurevaStatus, 'pending');
  assert.equal(p7.aurevaNextAttemptAt!.getTime(), now.getTime() + 720 * 60_000);
  const p8 = applyOutcome(8, retry, now);
  assert.equal(p8.aurevaStatus, 'failed');
  assert.equal(p8.aurevaNextAttemptAt, null);
  assert.equal(p8.aurevaError, 'down');

  const manual = applyOutcome(1, retry, now, { manual: true });
  assert.equal(manual.aurevaStatus, 'failed');
  assert.equal(manual.aurevaNextAttemptAt, null);
  assert.equal(manual.aurevaError, 'down');
});

test('applyOutcome: enrolled stores course status and new_user and clears the error', () => {
  const p = applyOutcome(3, { kind: 'enrolled', extended: false, courseStatus: 'coming_soon', newUser: true, accessEndsAt: null, emailSent: null }, now);
  assert.equal(p.aurevaStatus, 'enrolled');
  assert.equal(p.aurevaCourseStatus, 'coming_soon');
  assert.equal(p.aurevaNewUser, true);
  assert.equal(p.aurevaError, null);
  assert.equal(p.aurevaNextAttemptAt, null);
  assert.equal(p.aurevaEnrolledAt!.getTime(), now.getTime());
});

const row = (over: Partial<Parameters<typeof canClaim>[0]> = {}) => ({
  status: 'active',
  aurevaStatus: 'pending',
  aurevaLastAttemptAt: null as Date | null,
  aurevaNextAttemptAt: null as Date | null,
  ...over,
});

test('canClaim: automatic needs active + pending + no attempt in the last 30 s', () => {
  assert.equal(CLAIM_GAP_MS, 30_000);
  assert.equal(canClaim(row(), now, false), true);
  assert.equal(canClaim(row({ aurevaLastAttemptAt: new Date(now.getTime() - 31_000) }), now, false), true);
  assert.equal(canClaim(row({ status: 'pending' }), now, false), false);
  assert.equal(canClaim(row({ aurevaStatus: 'enrolled' }), now, false), false);
  assert.equal(canClaim(row({ aurevaStatus: 'failed' }), now, false), false);
  assert.equal(canClaim(row({ aurevaLastAttemptAt: new Date(now.getTime() - 10_000) }), now, false), false);
});

test('canClaim: manual also allows failed, already_enrolled and enrolled (a mistyped email is fixed this way)', () => {
  assert.equal(canClaim(row({ aurevaStatus: 'failed' }), now, true), true);
  assert.equal(canClaim(row({ aurevaStatus: 'already_enrolled' }), now, true), true);
  assert.equal(canClaim(row({ aurevaStatus: 'pending' }), now, true), true);
  assert.equal(canClaim(row({ aurevaStatus: 'enrolled' }), now, true), true);
  assert.equal(canClaim(row({ aurevaStatus: 'none' }), now, true), false);
  assert.equal(canClaim(row({ status: 'cancelled', aurevaStatus: 'failed' }), now, true), false);
  assert.equal(canClaim(row({ aurevaStatus: 'failed', aurevaLastAttemptAt: new Date(now.getTime() - 10_000) }), now, true), false);
});

function fakeSteps(enrolResult: AurevaResult, course: { aurevaCourseId: string | null; status: string } | null) {
  const calls = { enrol: [] as unknown[], patches: [] as unknown[], courseStatus: [] as string[], sent: [] as string[] };
  let claimed = false;
  const steps = {
    // The database claim hands the row out once; the second caller finds nothing to claim.
    claim: async () => {
      if (claimed) return null;
      claimed = true;
      return { id: 'e1', courseId: 'c1', patientName: 'Asha Rao', patientEmail: 'asha@example.com', patientPhone: '+91 98765 43210', aurevaAttempts: 1 };
    },
    loadCourse: async () => course,
    loadPayment: async () => ({ id: 'p1', months: 3, amount: 599700, providerPaymentId: 'pay_1' }),
    markPaymentSent: async (id: string) => { calls.sent.push(id); return false; },
    writePatch: async (_id: string, patch: unknown) => void calls.patches.push(patch),
    updateCourseStatus: async (_id: string, status: string) => void calls.courseStatus.push(status),
    enrol: async (input: unknown) => {
      calls.enrol.push(input);
      return enrolResult;
    },
    now: () => now,
  };
  return { steps, calls };
}

test('two sends for one enrolment make one Aureva call', async () => {
  const { steps, calls } = fakeSteps({ kind: 'enrolled', extended: false, courseStatus: 'live', newUser: true, accessEndsAt: null, emailSent: null }, { aurevaCourseId: 'A1', status: 'live' });
  const [a, b] = await Promise.all([claimAndSend(steps), claimAndSend(steps)]);
  assert.deepEqual([a, b].sort(), ['sent', 'skipped']);
  assert.equal(calls.enrol.length, 1);
  assert.deepEqual(calls.enrol[0], { name: 'Asha Rao', email: 'asha@example.com', phone: '9876543210', courseId: 'A1', months: 3, amountPaid: 5997, paymentId: 'pay_1' });
  assert.deepEqual(calls.sent, ['p1']);
  assert.equal(calls.patches.length, 1);
  assert.equal((calls.patches[0] as { aurevaStatus: string }).aurevaStatus, 'enrolled');
  assert.deepEqual(calls.courseStatus, []);
});

test('claimAndSend: a course with no Aureva id is rejected without calling Aureva', async () => {
  const { steps, calls } = fakeSteps({ kind: 'enrolled', extended: false, courseStatus: 'live', newUser: false, accessEndsAt: null, emailSent: null }, { aurevaCourseId: null, status: 'live' });
  assert.equal(await claimAndSend(steps), 'sent');
  assert.equal(calls.enrol.length, 0);
  const patch = calls.patches[0] as { aurevaStatus: string; aurevaError: string };
  assert.equal(patch.aurevaStatus, 'failed');
  assert.equal(patch.aurevaError, 'no_course_id');
});

test('claimAndSend: Aureva course status updates ours, except for a hidden course', async () => {
  const live = fakeSteps({ kind: 'enrolled', extended: false, courseStatus: 'coming_soon', newUser: false, accessEndsAt: null, emailSent: null }, { aurevaCourseId: 'A1', status: 'live' });
  await claimAndSend(live.steps);
  assert.deepEqual(live.calls.courseStatus, ['coming_soon']);
  const hidden = fakeSteps({ kind: 'enrolled', extended: false, courseStatus: 'live', newUser: false, accessEndsAt: null, emailSent: null }, { aurevaCourseId: 'A1', status: 'hidden' });
  await claimAndSend(hidden.steps);
  assert.deepEqual(hidden.calls.courseStatus, []);
});

test('claimAndSend: a retry answer writes a pending patch and logs ids and kind only', async () => {
  const { steps, calls } = fakeSteps({ kind: 'retry', httpStatus: 503, reason: 'http_503' }, { aurevaCourseId: 'A1', status: 'live' });
  const lines: string[] = [];
  await claimAndSend({ ...steps, log: { info: (m: string) => void lines.push(m), error: () => {} } });
  assert.equal((calls.patches[0] as { aurevaStatus: string }).aurevaStatus, 'pending');
  const logged = lines.join('\n');
  assert.match(logged, /e1/);
  assert.doesNotMatch(logged, /asha|Asha|9876543210|A1/);
});

test('claimAndSend: missing patient name or email is rejected without calling Aureva', async () => {
  for (const missing of [{ patientName: null }, { patientEmail: ' ' }]) {
    const { steps, calls } = fakeSteps({ kind: 'enrolled', extended: false, courseStatus: 'live', newUser: false, accessEndsAt: null, emailSent: null }, { aurevaCourseId: 'A1', status: 'live' });
    const claim = steps.claim;
    assert.equal(await claimAndSend({ ...steps, claim: async () => ({ ...(await claim())!, ...missing }) }), 'sent');
    assert.equal(calls.enrol.length, 0);
    assert.equal((calls.patches[0] as { aurevaError: string }).aurevaError, 'no_patient_details');
  }
});

test('claimWhere: automatic claims pending only; manual adds failed, already_enrolled and enrolled; both gate on status and last attempt', () => {
  const pg = new PgDialect();
  const auto = pg.sqlToQuery(claimWhere('e1', false)!);
  const manual = pg.sqlToQuery(claimWhere('e1', true)!);
  for (const q of [auto, manual]) {
    assert.match(q.sql, /"status" = \$/);
    assert.match(q.sql, /"aureva_status" in \(/);
    assert.match(q.sql, /"aureva_last_attempt_at" is null or "yoga_enrolments"\."aureva_last_attempt_at" <= now\(\) - interval '30 seconds'/);
  }
  assert.deepEqual(auto.params, ['e1', 'active', 'pending']);
  assert.deepEqual(manual.params, ['e1', 'active', 'pending', 'failed', 'already_enrolled', 'enrolled']);
});

test('canClaim: an automatic send waits for aureva_next_attempt_at; a manual send does not', () => {
  const later = new Date(now.getTime() + 60_000);
  const earlier = new Date(now.getTime() - 1);
  assert.equal(canClaim(row({ aurevaNextAttemptAt: later }), now, false), false);
  assert.equal(canClaim(row({ aurevaNextAttemptAt: earlier }), now, false), true);
  assert.equal(canClaim(row({ aurevaNextAttemptAt: now }), now, false), true);
  assert.equal(canClaim(row({ aurevaNextAttemptAt: null }), now, false), true);
  assert.equal(canClaim(row({ aurevaNextAttemptAt: later }), now, true), true);
});

test('claimWhere: the automatic claim also needs the next attempt due (database clock); the manual one does not', () => {
  const pg = new PgDialect();
  const auto = pg.sqlToQuery(claimWhere('e1', false)!);
  const manual = pg.sqlToQuery(claimWhere('e1', true)!);
  assert.match(auto.sql, /"aureva_next_attempt_at" is null or "yoga_enrolments"\."aureva_next_attempt_at" <= now\(\)/);
  assert.doesNotMatch(manual.sql, /aureva_next_attempt_at/);
});

test('claimAndSend: with Aureva not configured nothing is claimed, so the row stays pending for the job', async () => {
  const { steps, calls } = fakeSteps({ kind: 'enrolled', extended: false, courseStatus: 'live', newUser: true, accessEndsAt: null, emailSent: null }, { aurevaCourseId: 'A1', status: 'live' });
  let claims = 0;
  const claim = steps.claim;
  const out = await claimAndSend({ ...steps, configured: false, claim: async () => (claims++, claim()) });
  assert.equal(out, 'skipped');
  assert.equal(claims, 0);
  assert.equal(calls.enrol.length, 0);
  assert.equal(calls.patches.length, 0);
  // Configured (the default when not given): the send goes ahead.
  assert.equal(await claimAndSend({ ...steps, configured: true }), 'sent');
});

// ---- renewals (API v2.1) ----

test('claimAndSend: a renewal answer stores Aureva\'s end date and keeps the row enrolled', async () => {
  const { steps, calls } = fakeSteps(
    { kind: 'enrolled', extended: true, courseStatus: null, newUser: null, accessEndsAt: '2027-02-28T10:00:00.000Z', emailSent: null },
    { aurevaCourseId: 'A1', status: 'live' },
  );
  await claimAndSend(steps);
  const patch = calls.patches[0] as { aurevaStatus: string; endsAt: Date; aurevaEmailSent?: boolean };
  assert.equal(patch.aurevaStatus, 'enrolled');
  assert.equal(patch.endsAt.toISOString(), '2027-02-28T10:00:00.000Z');
  assert.equal('aurevaEmailSent' in patch, false); // a renewal sends no email: the first result stays
  assert.equal('aurevaCourseStatus' in patch, false);
  assert.deepEqual(calls.courseStatus, []);
});

test('claimAndSend: when another captured payment still waits, the row goes back to pending for the job', async () => {
  const { steps, calls } = fakeSteps(
    { kind: 'enrolled', extended: false, courseStatus: 'live', newUser: true, accessEndsAt: null, emailSent: true },
    { aurevaCourseId: 'A1', status: 'live' },
  );
  let reset = 0;
  await claimAndSend({ ...steps, markPaymentSent: async () => true, resetAttempts: async () => void (reset += 1) });
  const patch = calls.patches[0] as { aurevaStatus: string; aurevaNextAttemptAt: Date; aurevaEmailSent: boolean };
  assert.equal(patch.aurevaStatus, 'pending');
  assert.equal(patch.aurevaNextAttemptAt.getTime(), now.getTime());
  assert.equal(patch.aurevaEmailSent, true);
  assert.equal(reset, 1);
});

test('claimAndSend: a failed send does not mark the payment sent', async () => {
  const { steps, calls } = fakeSteps({ kind: 'retry', httpStatus: 503, reason: 'http_503' }, { aurevaCourseId: 'A1', status: 'live' });
  await claimAndSend(steps);
  assert.deepEqual(calls.sent, []);
});

test('claimAndSend: an enrolment with no captured payment is rejected without calling Aureva', async () => {
  const { steps, calls } = fakeSteps({ kind: 'already_enrolled' }, { aurevaCourseId: 'A1', status: 'live' });
  await claimAndSend({ ...steps, loadPayment: async () => null });
  assert.equal(calls.enrol.length, 0);
  assert.equal((calls.patches[0] as { aurevaError: string }).aurevaError, 'no_payment');
});

test('access rules: 31 days a month plus 3; a renewal never shortens; renew opens 4 days before the end (day 30 of a month)', () => {
  const day = 86_400_000;
  assert.equal(accessEndsAt(now, 1).getTime() - now.getTime(), 34 * day);
  assert.equal(accessEndsAt(now, 3).getTime() - now.getTime(), 96 * day);
  const later = new Date(now.getTime() + 200 * day);
  assert.equal(extendedEndsAt(later, now, 1).getTime(), later.getTime());
  assert.equal(extendedEndsAt(new Date(now.getTime() + 2 * day), now, 1).getTime(), now.getTime() + 34 * day);
  assert.equal(extendedEndsAt(null, now, 2).getTime(), now.getTime() + 65 * day);
  assert.equal(renewable(null, now), false);
  assert.equal(renewable(new Date(now.getTime() + 5 * day), now), false);
  assert.equal(renewable(new Date(now.getTime() + 4 * day), now), true);
  // one month bought now: Renew is not offered on day 29, and is from day 30
  const oneMonth = accessEndsAt(now, 1);
  assert.equal(renewable(oneMonth, new Date(now.getTime() + 29 * day)), false);
  assert.equal(renewable(oneMonth, new Date(now.getTime() + 30 * day)), true);
  assert.equal(renewable(new Date(now.getTime() - day), now), true);
  assert.equal(accessEnded(null, now), false);
  assert.equal(accessEnded(new Date(now.getTime() - 1), now), true);
  assert.equal(accessEnded(new Date(now.getTime() + 1), now), false);
});
