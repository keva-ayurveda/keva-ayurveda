import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressSchema, phoneSchema } from './lib/orders';
import { consultationSchema } from './lib/consultation';
import { websiteAppointmentSchema } from './lib/appointments';
import { zEmail, zOptionalGstin, zOptionalPincode, zOptionalPhoneAsTyped, zSlug, zOptionalHsn, zDiscountCode } from './lib/validators';

const address = {
  name: 'Asha Rao',
  phone: '98765 43210',
  line1: '12 MG Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560001',
};

test('address: every shape of a mobile is stored as E.164; junk is refused', () => {
  const ok = addressSchema.safeParse({ ...address, phone: '+91 98765-43210' });
  assert.ok(ok.success);
  assert.equal(ok.data.phone, '+919876543210');
  assert.equal(ok.data.country, 'IN');
  // An Indian number must be a mobile: a bare 10 digits starting 1 to 5 cannot be one.
  for (const phone of ['12345', '1234567890', '+91 1234567890']) {
    assert.equal(addressSchema.safeParse({ ...address, phone }).success, false, phone);
  }
  assert.equal(phoneSchema.safeParse('0044 7700 900123').data, '+447700900123');
});

test('address: the recipient name is letters, the PIN six digits, lines trimmed', () => {
  assert.equal(addressSchema.safeParse({ ...address, name: 'Asha 123' }).success, false);
  assert.equal(addressSchema.safeParse({ ...address, name: 'साक्षी शर्मा' }).success, true);
  assert.equal(addressSchema.safeParse({ ...address, pincode: '060001' }).success, false);
  assert.equal(addressSchema.safeParse({ ...address, line1: '  12 MG Road  ' }).data?.line1, '12 MG Road');
  assert.equal(addressSchema.safeParse({ ...address, city: '  ' }).success, false);
});

test('email: the shared rule, lower-cased', () => {
  assert.equal(zEmail.parse('  Name@Example.COM '), 'name@example.com');
  for (const bad of ['a@b', 'a..b@example.com', 'a@b@c.com', 'name@example.c']) {
    assert.equal(zEmail.safeParse(bad).success, false, bad);
  }
});

test('booking forms: name must be letters, phone a real number, email optional', () => {
  const now = new Date('2026-12-26T06:00:00Z');
  const base = { name: 'Asha Rao', phone: '9876543210', visitType: 'new', concern: 'Skin', location: 'BTM Layout - Bangalore', preferredDate: '2026-12-27' };
  assert.equal(consultationSchema(now).safeParse(base).success, true);
  assert.equal(consultationSchema(now).safeParse({ ...base, name: 'A' }).success, false);
  assert.equal(consultationSchema(now).safeParse({ ...base, name: 'Asha 9' }).success, false);
  assert.equal(consultationSchema(now).safeParse({ ...base, phone: '1234567890' }).success, false);
  assert.equal(consultationSchema(now).safeParse({ ...base, email: '' }).data?.email, undefined);
  assert.equal(consultationSchema(now).safeParse({ ...base, email: 'a@b' }).success, false);
  const appt = websiteAppointmentSchema(now).safeParse({ name: 'Asha Rao', phone: '+971 50 123 4567', kind: 'enquiry' });
  assert.ok(appt.success);
  assert.equal(appt.data.phone, '971501234567');
});

test('settings: GSTIN check character, optional PIN and phone kept as typed', () => {
  assert.equal(zOptionalGstin.parse(' 27aapfu0939f1zv '), '27AAPFU0939F1ZV');
  assert.equal(zOptionalGstin.safeParse('27AAPFU0939F1ZW').success, false, 'wrong check character');
  assert.equal(zOptionalGstin.parse(''), '');
  assert.equal(zOptionalPincode.safeParse('56000').success, false);
  assert.equal(zOptionalPincode.parse(''), '');
  assert.equal(zOptionalPhoneAsTyped.parse('080 2345 6789 '), '080 2345 6789', 'a landline is fine for the seller record');
  assert.equal(zOptionalPhoneAsTyped.safeParse('1234').success, false);
});

test('catalogue: slug, HSN, SKU and discount code shapes', () => {
  assert.equal(zSlug.safeParse('Summer Sale').success, false);
  assert.equal(zSlug.parse('summer-sale'), 'summer-sale');
  assert.equal(zOptionalHsn.parse(''), null);
  assert.equal(zOptionalHsn.parse('30049011'), '30049011');
  assert.equal(zOptionalHsn.safeParse('300').success, false);
  assert.equal(zDiscountCode.safeParse('WELCOME 10').success, false);
  assert.equal(zDiscountCode.parse('WELCOME10'), 'WELCOME10');
});
