import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAurevaRemove, classifyAurevaResponse, enrolAtAureva, parseAurevaCourses, removeAtAureva } from './lib/aureva';

const input = { name: 'A B', email: 'a@b.com', phone: null, courseId: 'meru_dhanda', months: 1, amountPaid: 1999, paymentId: 'pay_1' };

test('enrolled, live', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: true, course_status: 'live' }),
  { kind: 'enrolled', extended: false, courseStatus: 'live', newUser: true, accessEndsAt: null, emailSent: null }));
test('enrolled, coming soon, existing user', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: false, course_status: 'coming_soon' }),
  { kind: 'enrolled', extended: false, courseStatus: 'coming_soon', newUser: false, accessEndsAt: null, emailSent: null }));
test('already enrolled', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Already enrolled', new_user: false }), { kind: 'already_enrolled' }));
test('400 unknown course is rejected', () => assert.deepEqual(
  classifyAurevaResponse(400, { error: 'Unknown course ID', valid_course_ids: ['a'] }), { kind: 'rejected', httpStatus: 400, reason: 'unknown_course' }));
test('401 is rejected', () => assert.deepEqual(
  classifyAurevaResponse(401, { error: 'Unauthorized' }), { kind: 'rejected', httpStatus: 401, reason: 'unauthorized' }));
test('other 4xx is rejected', () => assert.equal(classifyAurevaResponse(422, {}).kind, 'rejected'));
for (const s of [408, 429, 500, 502, 503]) test(`${s} is retried`, () => assert.equal(classifyAurevaResponse(s, null).kind, 'retry'));
for (const body of [null, '<html>', {}, { success: false }, { success: true, message: 'Something new' }])
  test(`200 with unexpected body ${JSON.stringify(body)} is retried as bad_body`, () =>
    assert.deepEqual(classifyAurevaResponse(200, body), { kind: 'retry', httpStatus: 200, reason: 'bad_body' }));

test('request: JSON POST, key in body, no Authorization header, phone omitted when null', async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fake = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify({ success: true, message: 'Already enrolled', new_user: false }), { status: 200 });
  }) as unknown as typeof fetch;
  await enrolAtAureva(input, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' });
  assert.equal(seen!.url, 'https://x.test/e');
  assert.equal(seen!.init.method, 'POST');
  assert.deepEqual(JSON.parse(String(seen!.init.body)), { api_key: 'test-key', action: 'enroll', patient_name: 'A B', patient_email: 'a@b.com', course_id: 'meru_dhanda', months: 1, amount_paid: 1999, payment_id: 'pay_1' });
  assert.equal(new Headers(seen!.init.headers).has('authorization'), false);
  assert.equal(new Headers(seen!.init.headers).get('content-type'), 'application/json');
});

test('phone is sent when present', async () => {
  let body: unknown;
  const fake = (async (_u: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return new Response('{}', { status: 200 });
  }) as unknown as typeof fetch;
  await enrolAtAureva({ ...input, phone: '9876543210' }, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' });
  assert.equal((body as Record<string, unknown>).patient_phone, '9876543210');
});

test('non-JSON 200 body from fetch is retry/bad_body', async () => {
  const fake = (async () => new Response('<html>oops</html>', { status: 200 })) as unknown as typeof fetch;
  assert.deepEqual(await enrolAtAureva(input, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' }),
    { kind: 'retry', httpStatus: 200, reason: 'bad_body' });
});

test('a thrown fetch is retry/network, an abort is retry/timeout, and neither result mentions the key', async () => {
  const boom = (async () => { throw new Error('connect failed test-key'); }) as unknown as typeof fetch;
  const r1 = await enrolAtAureva(input, { fetch: boom, url: 'https://x.test/e', apiKey: 'test-key' });
  assert.deepEqual(r1, { kind: 'retry', httpStatus: null, reason: 'network' });
  const hang = ((_u: string, init: RequestInit) => new Promise((_res, rej) => {
    init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
  })) as unknown as typeof fetch;
  const r2 = await enrolAtAureva(input, { fetch: hang, url: 'https://x.test/e', apiKey: 'test-key', timeoutMs: 10 });
  assert.deepEqual(r2, { kind: 'retry', httpStatus: null, reason: 'timeout' });
  assert.equal((JSON.stringify(r1) + JSON.stringify(r2)).includes('test-key'), false);
});

test('missing url or key: rejected with reason not_configured, no fetch call', async () => {
  let calls = 0;
  const fake = (async () => { calls++; return new Response('{}'); }) as unknown as typeof fetch;
  const expected = { kind: 'rejected', httpStatus: 0, reason: 'not_configured' };
  assert.deepEqual(await enrolAtAureva(input, { fetch: fake, url: '', apiKey: 'test-key' }), expected);
  assert.deepEqual(await enrolAtAureva(input, { fetch: fake, url: 'https://x.test/e', apiKey: '' }), expected);
  assert.equal(calls, 0);
});

// ---- API v2.1 ----

test('v2.1 first enrolment: end date and email result are read', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: true, course_status: 'live', access_ends_at: '2027-01-26T10:00:00.000Z', email_sent: false }),
  { kind: 'enrolled', extended: false, courseStatus: 'live', newUser: true, accessEndsAt: '2027-01-26T10:00:00.000Z', emailSent: false }));
test('v2.1 renewal: "Access extended" is a success, not a bad body', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Access extended', access_ends_at: '2027-02-28T10:00:00.000Z' }),
  { kind: 'enrolled', extended: true, courseStatus: null, newUser: null, accessEndsAt: '2027-02-28T10:00:00.000Z', emailSent: null }));
test('v2.1: an unreadable end date is dropped', () => {
  const r = classifyAurevaResponse(200, { success: true, message: 'Access extended', access_ends_at: 'soon' });
  assert.equal(r.kind === 'enrolled' && r.accessEndsAt, null);
});
test('v2.1: a 400 that lists valid_course_ids is an unknown course whatever the error text', () => assert.deepEqual(
  classifyAurevaResponse(400, { error: 'course_id not found', valid_course_ids: ['a'] }), { kind: 'rejected', httpStatus: 400, reason: 'unknown_course' }));
test('months, amount and payment id are sent; amount and id are left out when unknown', async () => {
  const bodies: Record<string, unknown>[] = [];
  const fake = (async (_u: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response('{}', { status: 200 });
  }) as unknown as typeof fetch;
  await enrolAtAureva({ ...input, months: 3, amountPaid: 5997 }, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' });
  await enrolAtAureva({ ...input, amountPaid: null, paymentId: null }, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' });
  assert.equal(bodies[0]!.months, 3);
  assert.equal(bodies[0]!.amount_paid, 5997);
  assert.equal(bodies[0]!.payment_id, 'pay_1');
  assert.equal('amount_paid' in bodies[1]!, false);
  assert.equal('payment_id' in bodies[1]!, false);
});

test('remove: 200 removed, 404 not enrolled, 409 conflict, others failed with a fixed word', () => {
  assert.deepEqual(classifyAurevaRemove(200, { success: true, message: 'Access removed' }), { kind: 'removed' });
  assert.deepEqual(classifyAurevaRemove(200, { success: true, message: 'Access already ended' }), { kind: 'removed' });
  assert.deepEqual(classifyAurevaRemove(404, {}), { kind: 'not_enrolled' });
  assert.deepEqual(classifyAurevaRemove(409, {}), { kind: 'conflict' });
  assert.deepEqual(classifyAurevaRemove(401, {}), { kind: 'failed', reason: 'unauthorized' });
  assert.deepEqual(classifyAurevaRemove(500, null), { kind: 'failed', reason: 'http_500' });
});
test('remove request: action remove with the email and course only', async () => {
  let body: unknown;
  const fake = (async (_u: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ success: true, message: 'Access removed' }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await removeAtAureva({ email: 'a@b.com', courseId: 'meru_dhanda' }, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' });
  assert.deepEqual(r, { kind: 'removed' });
  assert.deepEqual(body, { api_key: 'test-key', action: 'remove', patient_email: 'a@b.com', course_id: 'meru_dhanda' });
});
test('remove without configuration fails without a call', async () => {
  assert.deepEqual(await removeAtAureva({ email: 'a@b.com', courseId: 'x' }, { url: '', apiKey: '' }), { kind: 'failed', reason: 'not_configured' });
});

test('course list: usable entries are read, broken ones dropped, a non-list is null', () => {
  assert.equal(parseAurevaCourses({ nope: 1 }), null);
  assert.deepEqual(
    parseAurevaCourses({ courses: [
      { course_id: 'meru_dhanda', name: 'Meru Dhanda', subtitle: 'Spine', description: 'd', status: 'live', days: 60, aureva_price_inr_per_month: 1999 },
      { course_id: 'pcos_yoga', name: 'PCOS Support', status: 'coming_soon', days: null, aureva_price_inr_per_month: null },
      { course_id: 'Bad Id', name: 'x', status: 'live' },
      { course_id: 'no_name', status: 'live' },
      { course_id: 'odd_status', name: 'x', status: 'retired' },
      'text',
    ] }),
    [
      { courseId: 'meru_dhanda', name: 'Meru Dhanda', subtitle: 'Spine', description: 'd', status: 'live', days: 60, pricePerMonth: 1999 },
      { courseId: 'pcos_yoga', name: 'PCOS Support', subtitle: null, description: null, status: 'coming_soon', days: null, pricePerMonth: null },
    ],
  );
});
