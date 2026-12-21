import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ageOn,
  franchiseListQuery,
  franchisePatchSchema,
  franchiseRow,
  franchiseStatusesOf,
  parseFranchiseApplication,
  parseFranchiseSearch,
} from './lib/franchise';

/** Pure parts of the franchise application form and its admin list (client module, see FRANCHISE.md). */

const NOW = new Date('2026-12-21T06:00:00Z');
const valid = {
  name: 'Asha Rao',
  dateOfBirth: '1985-04-12',
  education: 'MBA',
  occupation: 'Business owner',
  phone: '98765 43210',
  email: 'Asha@Example.com',
  addressLine1: '12, 5th Cross',
  city: 'Mysuru',
  state: 'Karnataka',
  country: 'India',
  pinCode: '570001',
  consent: true,
  website: '',
};

const fieldsOf = (body: unknown) => {
  const r = parseFranchiseApplication(body, NOW);
  return r.kind === 'invalid' ? r.fields : r.kind;
};

test('a complete application is read, with the phone and email normalised', () => {
  const r = parseFranchiseApplication(valid, NOW);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.equal(r.data.phone, '919876543210');
  assert.equal(r.data.email, 'asha@example.com');
});

test('a filled honeypot is a silent success, whatever else the body holds', () => {
  assert.deepEqual(parseFranchiseApplication({ ...valid, website: 'http://spam' }, NOW), { kind: 'honeypot' });
  assert.deepEqual(parseFranchiseApplication({ website: 'x' }, NOW), { kind: 'honeypot' });
});

test('each bad value is reported by its field', () => {
  assert.deepEqual(fieldsOf({ ...valid, name: 'A5ha' }), ['name']);
  assert.deepEqual(fieldsOf({ ...valid, phone: '12345' }), ['phone']);
  assert.deepEqual(fieldsOf({ ...valid, email: 'asha@' }), ['email']);
  assert.deepEqual(fieldsOf({ ...valid, city: 'Mysuru 2' }), ['city']);
  assert.deepEqual(fieldsOf({ ...valid, dateOfBirth: '1985-02-30' }), ['dateOfBirth']);
  assert.deepEqual(fieldsOf({ ...valid, reason: 'x'.repeat(1001) }), ['reason']);
  assert.deepEqual(fieldsOf({ ...valid, consent: false }), ['consent']);
  assert.deepEqual(fieldsOf({ ...valid, extra: 'x' }), ['body']);
});

test('the applicant must be an adult', () => {
  assert.equal(ageOn('2008-12-21', NOW), 18);
  assert.equal(ageOn('2008-12-22', NOW), 17);
  assert.equal(fieldsOf({ ...valid, dateOfBirth: '2008-12-21' }), 'ok');
  assert.deepEqual(fieldsOf({ ...valid, dateOfBirth: '2008-12-22' }), ['dateOfBirth']);
  assert.deepEqual(fieldsOf({ ...valid, dateOfBirth: '2030-01-01' }), ['dateOfBirth']);
});

test('an Indian PIN code is six digits; another country may use its own postcode', () => {
  assert.deepEqual(fieldsOf({ ...valid, pinCode: '057001' }), ['pinCode']);
  assert.deepEqual(fieldsOf({ ...valid, pinCode: 'SW1A 1AA' }), ['pinCode']);
  assert.equal(fieldsOf({ ...valid, country: 'United Kingdom', state: 'England', city: 'London', pinCode: 'SW1A 1AA' }), 'ok');
});

test('the stored row keeps every answer whole, and leaves unanswered questions out', () => {
  const long = 'Growth. '.repeat(100).trim();
  const r = parseFranchiseApplication({ ...valid, addressLine2: 'Jayanagar', reason: long, turnover: '' }, NOW);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  const row = franchiseRow(r.data, NOW);
  assert.equal(row.addressLine2, 'Jayanagar');
  assert.equal(row.dateOfBirth, '1985-04-12');
  assert.deepEqual(row.answers, { reason: long });
  assert.equal(row.consentAt, NOW);
  assert.equal(franchiseRow({ ...r.data, addressLine2: undefined }, NOW).addressLine2, null);
});

test('the admin list reads its status filter and its one search box', () => {
  assert.deepEqual(franchiseStatusesOf('new, closed,bogus'), ['new', 'closed']);
  assert.deepEqual(franchiseStatusesOf(undefined), []);
  assert.deepEqual(parseFranchiseSearch('+91 98765 43210'), { kind: 'phone', pattern: '%919876543210%' });
  assert.deepEqual(parseFranchiseSearch('09876543210'), { kind: 'phone', pattern: '%9876543210%' });
  assert.deepEqual(parseFranchiseSearch('50%_off'), { kind: 'text', pattern: '%50\\%\\_off%' });
  assert.equal(parseFranchiseSearch('  '), null);
  assert.equal(franchiseListQuery.safeParse({ q: 'x'.repeat(81) }).success, false);
});

test('a patch changes the status or the note, and nothing else', () => {
  assert.equal(franchisePatchSchema.safeParse({ status: 'contacted' }).success, true);
  assert.equal(franchisePatchSchema.safeParse({ note: null }).success, true);
  assert.equal(franchisePatchSchema.safeParse({}).success, false);
  assert.equal(franchisePatchSchema.safeParse({ status: 'confirmed' }).success, false);
  assert.equal(franchisePatchSchema.safeParse({ name: 'x' }).success, false);
});
