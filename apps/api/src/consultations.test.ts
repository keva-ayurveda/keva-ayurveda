import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { FEATURE_FLAGS } from '@store/core';
import { consultationRoutes } from './routes/consultations';
import { can, isPermission } from './lib/permissions';
import {
  MIN_DAYS_AHEAD,
  REFERENCE_ALPHABET,
  adminListQuery,
  adminPatchInput,
  cleanPagePath,
  dateWindow,
  generateReference,
  isDateInWindow,
  isHoneypotFilled,
  likePattern,
  normalizePhone,
  parseConsultation,
  parseSearch,
} from './lib/consultations';

/** 6 Dec 2026, 10:00 in India. */
const NOW = new Date('2026-12-06T04:30:00.000Z');

const valid = {
  enquiryType: 'consultation',
  branch: 'Marathahalli',
  preferredDate: '2026-12-16',
  name: 'Asha Rao',
  phone: '9876543210',
  email: 'asha@example.com',
  consent: true,
  pagePath: '/skin-care',
  website: '',
};

const fieldsOf = (body: unknown, now = NOW) => {
  const r = parseConsultation(body, now);
  return r.ok ? [] : Object.keys(r.fields).sort();
};

// ---------------- Phone ----------------

test('normalizePhone accepts the usual ways an Indian mobile number is typed', () => {
  for (const input of [
    '9876543210',
    '09876543210',
    '+919876543210',
    '919876543210',
    '98765 43210',
    '98765-43210',
    '+91 98765 43210',
    '+91-98765-43210',
    '  9876543210  ',
  ]) {
    assert.equal(normalizePhone(input), '+919876543210', input);
  }
  assert.equal(normalizePhone('6000000000'), '+916000000000');
});

test('normalizePhone refuses anything that is not a 10-digit mobile number starting 6 to 9', () => {
  for (const input of [
    '',
    '987654321', // 9 digits
    '98765432100', // 11 digits, no leading 0
    '5876543210', // starts with 5
    '0123456789',
    '+929876543210', // another country
    '+9109876543210',
    '98765x3210',
    '(987) 654-3210',
    '9876543210;drop',
    '００９８７６５４３２１０',
  ]) {
    assert.equal(normalizePhone(input), null, input);
  }
});

// ---------------- Date window ----------------

test('the date window runs from 7 to 60 days after today, with today taken in Asia/Kolkata', () => {
  assert.equal(MIN_DAYS_AHEAD, 7);
  assert.deepEqual(dateWindow(NOW), { min: '2026-12-13', max: '2027-02-04' });
  // 18:29 UTC is 23:59 in India: still the 6th. One minute later it is the 7th there.
  assert.equal(dateWindow(new Date('2026-12-06T18:29:59.000Z')).min, '2026-12-13');
  assert.deepEqual(dateWindow(new Date('2026-12-06T18:30:00.000Z')), { min: '2026-12-14', max: '2027-02-05' });
});

test('isDateInWindow includes both edges and nothing outside them', () => {
  assert.equal(isDateInWindow('2026-12-13', NOW), true);
  assert.equal(isDateInWindow('2027-02-04', NOW), true);
  assert.equal(isDateInWindow('2026-12-12', NOW), false);
  assert.equal(isDateInWindow('2026-12-06', NOW), false); // today
  assert.equal(isDateInWindow('2027-02-05', NOW), false);
  // Late evening UTC is already tomorrow in India, so the first allowed day moves on with it.
  assert.equal(isDateInWindow('2026-12-13', new Date('2026-12-06T18:30:00.000Z')), false);
});

test('isDateInWindow refuses anything that is not a real YYYY-MM-DD date', () => {
  for (const bad of ['', '2026-12-9', '16-12-2026', '2026/12/16', '2026-12-32', '2027-01-32', '2026-12-16T00:00:00Z', 'tomorrow']) {
    assert.equal(isDateInWindow(bad, NOW), false, bad);
  }
});

// ---------------- Search ----------------

test('a search of digits is a phone search, whatever spacing or punctuation it was typed with', () => {
  assert.deepEqual(parseSearch('98765'), { kind: 'phone', pattern: '%98765%' });
  assert.deepEqual(parseSearch(' 98765 43210 '), { kind: 'phone', pattern: '%9876543210%' });
  assert.deepEqual(parseSearch('+91 (98765) 432-10'), { kind: 'phone', pattern: '%919876543210%' });
  assert.deepEqual(parseSearch('[987]'), { kind: 'phone', pattern: '%987%' });
  // A full number typed with the trunk 0 still finds +91XXXXXXXXXX.
  assert.deepEqual(parseSearch('098765 43210'), { kind: 'phone', pattern: '%9876543210%' });
});

test('fewer than 3 digits, or digits mixed with anything else, is a text search', () => {
  assert.deepEqual(parseSearch('98'), { kind: 'text', pattern: '%98%' });
  assert.deepEqual(parseSearch('Asha'), { kind: 'text', pattern: '%Asha%' });
  assert.deepEqual(parseSearch('KC-7H2KQ9'), { kind: 'text', pattern: '%KC-7H2KQ9%' });
  assert.deepEqual(parseSearch('JP Nagar 7th'), { kind: 'text', pattern: '%JP Nagar 7th%' });
  assert.deepEqual(parseSearch('asha@example.com'), { kind: 'text', pattern: '%asha@example.com%' });
});

test('an empty search is no search', () => {
  assert.equal(parseSearch(undefined), null);
  assert.equal(parseSearch(null), null);
  assert.equal(parseSearch(''), null);
  assert.equal(parseSearch('   '), null);
});

test('wildcard characters in a search are escaped, so they match themselves only', () => {
  assert.equal(likePattern('100%'), '%100\\%%');
  assert.equal(likePattern('a_b'), '%a\\_b%');
  assert.equal(likePattern('a\\b'), '%a\\\\b%');
  assert.deepEqual(parseSearch('%'), { kind: 'text', pattern: '%\\%%' });
  assert.deepEqual(parseSearch('_a%\\'), { kind: 'text', pattern: '%\\_a\\%\\\\%' });
});

// ---------------- Request body ----------------

test('a valid request is accepted and normalised', () => {
  const r = parseConsultation({ ...valid, name: '  Asha   Rao ', email: ' Asha@Example.COM ', branch: ' Marathahalli ' }, NOW);
  assert.deepEqual(r, {
    ok: true,
    data: {
      enquiryType: 'consultation',
      branch: 'Marathahalli',
      preferredDate: '2026-12-16',
      name: 'Asha Rao',
      phone: '+919876543210',
      email: 'asha@example.com',
      pagePath: '/skin-care',
    },
  });
});

test('email and page path are optional; an empty email means none', () => {
  for (const email of ['', undefined, null]) {
    const r = parseConsultation({ ...valid, email, pagePath: undefined }, NOW);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.data.email, null);
      assert.equal(r.data.pagePath, null);
    }
  }
});

test('every branch in use passes the branch rule', () => {
  for (const branch of [
    'BTM Layout - Near Central Silk Board',
    'JP Nagar 7th Phase - Opp Neighbourhood Hospital',
    'A & B (East), Block 2/3.',
    'Online Consultation',
  ]) {
    assert.deepEqual(fieldsOf({ ...valid, branch }), [], branch);
  }
});

test('consent must be exactly true', () => {
  for (const consent of [false, 'true', 1, null, undefined]) {
    assert.deepEqual(fieldsOf({ ...valid, consent }), ['consent'], String(consent));
  }
});

test('a branch with other characters, or the wrong length, is refused', () => {
  for (const branch of ['<b>HSR</b>', 'HSR; drop table', 'HSR "Layout"', "HSR's", 'HSR\nLayout', 'HSR_Layout', 'H', ' H ', 'x'.repeat(81), 42]) {
    assert.deepEqual(fieldsOf({ ...valid, branch }), ['branch'], String(branch));
  }
});

test('a name with < or >, or the wrong length, is refused', () => {
  for (const name of ['<script>alert(1)</script>', 'Asha <Rao', 'Asha > Rao', 'A', '  A  ', 'x'.repeat(61), 7]) {
    assert.deepEqual(fieldsOf({ ...valid, name }), ['name'], String(name));
  }
  // Other scripts and punctuation are fine in a name.
  assert.deepEqual(fieldsOf({ ...valid, name: "आशा राव O'Neil-Jr." }), []);
});

test('bad enquiry type, phone, date, email and page path are each reported by field', () => {
  assert.deepEqual(fieldsOf({ ...valid, enquiryType: 'order_medicine' }), ['enquiryType']);
  assert.deepEqual(fieldsOf({ ...valid, phone: '12345' }), ['phone']);
  assert.deepEqual(fieldsOf({ ...valid, phone: 9876543210 }), ['phone']);
  assert.deepEqual(fieldsOf({ ...valid, preferredDate: '2026-12-12' }), ['preferredDate']);
  assert.deepEqual(fieldsOf({ ...valid, preferredDate: '2027-02-05' }), ['preferredDate']);
  assert.deepEqual(fieldsOf({ ...valid, email: 'not-an-email' }), ['email']);
  assert.deepEqual(fieldsOf({ ...valid, email: `${'a'.repeat(250)}@example.com` }), ['email']);
  assert.deepEqual(fieldsOf({ ...valid, pagePath: 'https://example.com/x' }), ['pagePath']);
  assert.deepEqual(fieldsOf({}), ['branch', 'consent', 'enquiryType', 'name', 'phone', 'preferredDate']);
  assert.deepEqual(fieldsOf(null), ['branch', 'consent', 'enquiryType', 'name', 'phone', 'preferredDate']);
});

test('error messages never repeat what was sent', () => {
  const r = parseConsultation({ ...valid, name: '<Secret Name>', phone: '12345', email: 'secret@' }, NOW);
  assert.equal(r.ok, false);
  const text = JSON.stringify(r);
  for (const sent of ['Secret Name', '12345', 'secret@']) assert.equal(text.includes(sent), false, sent);
});

test('the page path keeps the path only', () => {
  assert.equal(cleanPagePath('/skin-care?utm_source=x&phone=1#top'), '/skin-care');
  assert.equal(cleanPagePath('/blog/a-post#section'), '/blog/a-post');
  assert.equal(cleanPagePath('/'), '/');
  assert.equal(cleanPagePath(`/${'a'.repeat(199)}`), `/${'a'.repeat(199)}`);
  assert.equal(cleanPagePath(`/${'a'.repeat(200)}`), null);
  // A long query string does not count against the limit: it is removed first.
  assert.equal(cleanPagePath(`/x?${'q'.repeat(500)}`), '/x');
  for (const bad of ['', 'skin-care', 'https://example.com/x', '//evil.example/x', '/a b', '/<x>']) {
    assert.equal(cleanPagePath(bad), null, bad);
  }
});

// ---------------- Honeypot ----------------

test('the honeypot trips on any content and on nothing else', () => {
  assert.equal(isHoneypotFilled({ ...valid, website: '' }), false);
  assert.equal(isHoneypotFilled({ ...valid, website: '   ' }), false);
  assert.equal(isHoneypotFilled({ ...valid, website: undefined }), false);
  assert.equal(isHoneypotFilled({ ...valid, website: null }), false);
  assert.equal(isHoneypotFilled(null), false);
  assert.equal(isHoneypotFilled({ ...valid, website: 'https://spam.example' }), true);
  assert.equal(isHoneypotFilled({ ...valid, website: 'x' }), true);
  assert.equal(isHoneypotFilled({ ...valid, website: 1 }), true);
  // The body is otherwise valid: the honeypot is what decides, not the validation.
  assert.equal(parseConsultation({ ...valid, website: 'x' }, NOW).ok, true);
});

// ---------------- Reference ----------------

test('a reference is KC- and 6 characters from the unambiguous alphabet', () => {
  assert.equal(REFERENCE_ALPHABET, 'ABCDEFGHJKMNPQRSTUVWXYZ23456789');
  for (let i = 0; i < 200; i++) assert.match(generateReference(), /^KC-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.equal(generateReference(() => 0), 'KC-AAAAAA');
  assert.equal(generateReference((n) => n - 1), 'KC-999999');
  assert.notEqual(generateReference(), generateReference());
});

// ---------------- Admin input ----------------

test('the admin list query has the contract defaults and limits', () => {
  assert.deepEqual(adminListQuery.parse({}), { page: 1, pageSize: 25 });
  assert.deepEqual(adminListQuery.parse({ status: 'booked', q: ' asha ', page: '3', pageSize: '100' }), {
    status: 'booked',
    q: 'asha',
    page: 3,
    pageSize: 100,
  });
  assert.equal(adminListQuery.safeParse({ pageSize: '101' }).success, false);
  assert.equal(adminListQuery.safeParse({ page: '0' }).success, false);
  assert.equal(adminListQuery.safeParse({ status: 'done' }).success, false);
  assert.equal(adminListQuery.safeParse({ q: 'x'.repeat(81) }).success, false);
});

test('an admin update needs a status or a note; an empty note clears it', () => {
  assert.equal(adminPatchInput.safeParse({}).success, false);
  assert.equal(adminPatchInput.safeParse({ status: 'done' }).success, false);
  assert.equal(adminPatchInput.safeParse({ staffNote: 'x'.repeat(1001) }).success, false);
  assert.deepEqual(adminPatchInput.parse({ status: 'contacted' }), { status: 'contacted' });
  assert.deepEqual(adminPatchInput.parse({ staffNote: ' Called, no answer ' }), { staffNote: 'Called, no answer' });
  assert.deepEqual(adminPatchInput.parse({ staffNote: null }), { staffNote: null });
  assert.deepEqual(adminPatchInput.parse({ staffNote: '  ' }), { staffNote: null });
});

// ---------------- Flag, permissions and routes (no database needed) ----------------

test('the chat ships off until a store turns it on', () => {
  assert.equal(FEATURE_FLAGS.consultation_chat.defaultEnabled, false);
});

test('every role may read and update consultation requests', () => {
  for (const role of ['owner', 'manager', 'staff']) {
    assert.equal(can(role, 'consultation.read'), true, role);
    assert.equal(can(role, 'consultation.update'), true, role);
  }
});

async function collectRoutes() {
  const app = Fastify();
  const routes: { method: string; url: string; permission: unknown; rateLimit: unknown }[] = [];
  app.addHook('onRoute', (r) => {
    for (const method of Array.isArray(r.method) ? r.method : [r.method]) {
      if (method === 'HEAD') continue;
      const config = r.config as { permission?: unknown; rateLimit?: unknown } | undefined;
      routes.push({ method, url: r.url, permission: config?.permission, rateLimit: config?.rateLimit });
    }
  });
  await app.register(consultationRoutes);
  await app.ready();
  return { app, routes };
}

test('the plugin registers exactly the contract routes, with the contract permissions', async () => {
  const { app, routes } = await collectRoutes();
  await app.close();
  const table = Object.fromEntries(routes.map((r) => [`${r.method} ${r.url}`, r.permission ?? null]));
  assert.deepEqual(table, {
    'POST /v1/consultations': null,
    'GET /v1/admin/consultations': 'consultation.read',
    'PATCH /v1/admin/consultations/:id': 'consultation.update',
  });
  for (const r of routes.filter((x) => x.url.startsWith('/v1/admin'))) assert.equal(isPermission(r.permission), true, r.url);
  assert.deepEqual(routes.find((r) => r.url === '/v1/consultations')?.rateLimit, { max: 5, timeWindow: '1 minute' });
});

test('admin routes refuse a request without staff sign-in', async () => {
  const { app, routes } = await collectRoutes();
  for (const r of routes.filter((x) => x.url.startsWith('/v1/admin'))) {
    const res = await app.inject({
      method: r.method as 'GET',
      url: r.url.replace(':id', '00000000-0000-4000-8000-000000000001'),
      payload: {},
    });
    // 401 without a token; 503 when the test environment has no database at all. Never a 2xx.
    assert.ok([401, 503].includes(res.statusCode), `${r.method} ${r.url} → ${res.statusCode}`);
  }
  await app.close();
});

test('without a database the public route answers 503 and stores nothing', async () => {
  if (process.env.DATABASE_URL) return; // only meaningful (and only safe) with no database configured
  const { app } = await collectRoutes();
  const res = await app.inject({ method: 'POST', url: '/v1/consultations', payload: valid });
  assert.equal(res.statusCode, 503);
  await app.close();
});
