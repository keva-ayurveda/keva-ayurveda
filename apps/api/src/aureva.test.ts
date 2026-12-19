import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAurevaResponse, enrolAtAureva } from './lib/aureva';

const input = { name: 'A B', email: 'a@b.com', phone: null, courseId: 'meru_dhanda' };

test('enrolled, live', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: true, course_status: 'live' }),
  { kind: 'enrolled', courseStatus: 'live', newUser: true }));
test('enrolled, coming soon, existing user', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: false, course_status: 'coming_soon' }),
  { kind: 'enrolled', courseStatus: 'coming_soon', newUser: false }));
test('already enrolled', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Already enrolled', new_user: false }), { kind: 'already_enrolled' }));
test('400 unknown course is rejected', () => assert.deepEqual(
  classifyAurevaResponse(400, { error: 'Unknown course ID', valid_course_ids: ['a'] }), { kind: 'rejected', httpStatus: 400, reason: 'unknown_course' }));
test('401 is rejected', () => assert.deepEqual(
  classifyAurevaResponse(401, { error: 'Unauthorized' }), { kind: 'rejected', httpStatus: 401, reason: 'unauthorized' }));
test('other 4xx is rejected', () => assert.equal(classifyAurevaResponse(422, {}).kind, 'rejected'));
for (const s of [408, 429, 500, 502, 503]) test(`${s} is retried`, () => assert.equal(classifyAurevaResponse(s, null).kind, 'retry'));
for (const body of [null, '<html>', {}, { success: false }, { success: true, message: 'Patient enrolled successfully' }])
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
  assert.deepEqual(JSON.parse(String(seen!.init.body)), { api_key: 'test-key', patient_name: 'A B', patient_email: 'a@b.com', course_id: 'meru_dhanda' });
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
