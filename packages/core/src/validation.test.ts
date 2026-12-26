import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EMAIL_RE,
  INPUT_ATTRS,
  PERSON_NAME_RE,
  VALIDATION_MESSAGES,
  checkEmail,
  checkEmailOrPhone,
  checkGstin,
  checkHsn,
  checkINMobile,
  checkIsoDate,
  checkOrderNumber,
  checkPersonName,
  personNameRe,
  checkPhone,
  checkPincode,
  checkRupees,
  checkSlug,
  checkText,
  checkUrl,
  checkWholeNumber,
  htmlPattern,
  inMobileOf,
  isValidGstin,
  nationalDigitsOf,
  normalizePhoneDigits,
  normalizePhoneE164,
  paiseFromRupees,
  slugify,
  VALIDATION_MESSAGES as M,
} from './validation';

test('email: ordinary addresses pass, the usual typos fail', () => {
  for (const ok of ['name@example.com', 'first.last+tag@sub.example.co.in', "o'brien@example.org", 'a@b.io']) {
    assert.equal(checkEmail(ok), null, ok);
  }
  for (const bad of ['', ' ', 'name', 'name@', '@example.com', 'a@b', 'a@b.c', 'a..b@example.com', '.a@example.com', 'a.@example.com', 'a@b@c.com', 'a b@example.com', 'a@-example.com']) {
    assert.notEqual(checkEmail(bad), null, bad);
  }
  assert.equal(checkEmail('', { required: false }), null);
  assert.equal(checkEmail(''), M.required);
  assert.equal(checkEmail(`${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.com`), M.tooLong(254));
});

test('indian mobile: 10 digits starting 6 to 9', () => {
  assert.equal(checkINMobile('9876543210'), null);
  assert.equal(checkINMobile('5876543210'), M.inMobile);
  assert.equal(checkINMobile('98765'), M.inMobile);
  assert.equal(checkINMobile(''), M.required);
  assert.equal(inMobileOf('+91 98765 43210'), '9876543210');
  assert.equal(inMobileOf('0091 98765 43210'), '9876543210');
  assert.equal(inMobileOf('09876543210'), '9876543210');
  assert.equal(inMobileOf('919876543210'), '9876543210');
  assert.equal(inMobileOf('9198765'), '9198765', 'a number that is still being typed keeps its digits');
});

test('phone with a country picker', () => {
  assert.equal(checkPhone('9876543210', '91'), null);
  assert.equal(checkPhone('1876543210', '91'), M.inMobile);
  assert.equal(checkPhone('501234567', '971'), null);
  assert.equal(checkPhone('12345', '971'), M.phoneIntl);
  assert.equal(checkPhone('2015550123', '1'), null);
  assert.equal(checkPhone('201555', '1'), M.phoneIntl, '1 + 6 digits is too short for a real number');
  assert.equal(nationalDigitsOf('+91 98765 43210', '91'), '9876543210');
  assert.equal(nationalDigitsOf('0501234567', '971'), '501234567');
});

test('normalizePhoneDigits: every shape of the same number, mobiles only for India', () => {
  for (const raw of ['9876543210', '+91 98765 43210', '098765-43210', '919876543210', '0091 9876543210']) {
    assert.equal(normalizePhoneDigits(raw), '919876543210', raw);
  }
  assert.equal(normalizePhoneE164('98765 43210'), '+919876543210');
  assert.equal(normalizePhoneDigits('+44 7700 900123'), '447700900123');
  assert.equal(normalizePhoneDigits('1234567890'), null, 'an Indian number must be a mobile');
  assert.equal(normalizePhoneDigits('+91 1234567890'), null);
  assert.equal(normalizePhoneDigits('12345'), null);
  assert.equal(normalizePhoneDigits(''), null);
  assert.equal(normalizePhoneDigits(null), null);
});

test('pincode and postcode', () => {
  assert.equal(checkPincode('560001'), null);
  assert.equal(checkPincode('060001'), M.pincode);
  assert.equal(checkPincode('56000'), M.pincode);
});

test('person name: letters in any script', () => {
  for (const ok of ['Asha Rao', "O'Neil", 'Jean-Luc', 'Dr. A. K. Singh', 'साक्षी शर्मा', 'José']) assert.equal(checkPersonName(ok), null, ok);
  for (const bad of ['A', 'Asha123', 'asha@x', '<b>x</b>', 'x'.repeat(81)]) assert.equal(checkPersonName(bad), M.personName, bad);
});

test('gstin: shape and check character', () => {
  assert.equal(isValidGstin('27AAPFU0939F1ZV'), true);
  assert.equal(isValidGstin('07aagff2194n1z1'), true, 'case and spaces are normalised');
  assert.equal(isValidGstin('27AAPFU0939F1ZW'), false, 'wrong check character');
  assert.equal(isValidGstin('27AAPFU0939F1XV'), false, '14th must be Z');
  assert.equal(checkGstin(''), null, 'blank allowed by default');
  assert.equal(checkGstin('', { required: true }), M.required);
  assert.equal(checkGstin('27AAPFU0939F1ZW'), M.gstin);
});

test('hsn, slug, url, dates, numbers', () => {
  assert.equal(checkHsn('3004'), null);
  assert.equal(checkHsn('30049011'), null);
  assert.equal(checkHsn('300'), M.hsn);
  assert.equal(checkHsn('30049'), M.hsn);
  assert.equal(checkSlug('ashwagandha-churna'), null);
  assert.equal(checkSlug('Ashwagandha'), M.slug);
  assert.equal(checkSlug('a--b'), M.slug);
  assert.equal(slugify('  Ashwagandha Churna (100 g)! '), 'ashwagandha-churna-100-g');
  assert.equal(slugify('Café Noir'), 'cafe-noir');
  assert.equal(checkUrl('https://example.com/a?b=1'), null);
  assert.equal(checkUrl('example.com'), M.url);
  assert.equal(checkUrl('http://example.com', { https: true }), M.httpsUrl);
  assert.equal(checkIsoDate('2026-02-29'), M.date);
  assert.equal(checkIsoDate('2026-03-01', { min: '2026-03-02' }), M.dateMin('2026-03-02'));
  assert.equal(checkIsoDate('2026-03-01'), null);
  assert.equal(paiseFromRupees('1,299.50'), 129950);
  assert.equal(paiseFromRupees('₹ 499'), 49900);
  assert.equal(paiseFromRupees(''), null);
  assert.equal(paiseFromRupees('12.345'), null);
  assert.equal(checkRupees('0', { minPaise: 100 }), M.min('₹1'));
  assert.equal(checkRupees('abc'), M.rupees);
  assert.equal(checkWholeNumber('12'), null);
  assert.equal(checkWholeNumber('1.5'), M.wholeNumber);
  assert.equal(checkWholeNumber('-1', { min: 0 }), M.min('0'));
  assert.equal(checkText('   '), M.required);
  assert.equal(checkText('ab', { min: 3 }), M.tooShort(3));
  assert.equal(checkOrderNumber('ORD-1001'), null);
  assert.equal(checkOrderNumber('1001'), M.orderNumber);
  assert.equal(checkEmailOrPhone('name@example.com'), null);
  assert.equal(checkEmailOrPhone('98765 43210'), null);
  assert.equal(checkEmailOrPhone('name@'), M.email);
  assert.equal(checkEmailOrPhone('12345'), M.phoneIntl);
});

test('html pattern attributes compile with the v flag and agree with their regex', () => {
  const samples: Record<string, { ok: string[]; bad: string[] }> = {
    email: { ok: ['name@example.com'], bad: ['a@b', 'a..b@example.com'] },
    inMobile: { ok: ['9876543210'], bad: ['1876543210'] },
    pincode: { ok: ['560001'], bad: ['060001'] },
    personName: { ok: ['Asha Rao', 'साक्षी'], bad: ['A1'] },
    gstin: { ok: ['27AAPFU0939F1ZV'], bad: ['27AAPFU0939F1XV'] },
    hsn: { ok: ['3004', '300490'], bad: ['30049'] },
    sku: { ok: ['KA-001/A'], bad: ['KA 001'] },
    slug: { ok: ['summer-sale'], bad: ['Summer'] },
    url: { ok: ['https://example.com'], bad: ['example.com'] },
    rupees: { ok: ['499', '499.50'], bad: ['499.505', 'abc'] },
    otp: { ok: ['123456'], bad: ['12345'] },
    orderNumber: { ok: ['ORD-1001'], bad: ['1001'] },
  };
  for (const [key, { ok, bad }] of Object.entries(samples)) {
    const attrs = INPUT_ATTRS[key as keyof typeof INPUT_ATTRS] as { pattern?: string };
    assert.ok(attrs.pattern, `${key} has a pattern`);
    const re = new RegExp(`^(?:${attrs.pattern})$`, 'v');
    for (const v of ok) assert.ok(re.test(v), `${key} accepts ${v}`);
    for (const v of bad) assert.ok(!re.test(v), `${key} rejects ${v}`);
  }
  assert.equal(htmlPattern(EMAIL_RE), EMAIL_RE.source.slice(1, -1));
});

test('a person name may be given a longer cap where an API allows one', () => {
  const long = 'A' + 'b'.repeat(100);
  assert.equal(checkPersonName(long), VALIDATION_MESSAGES.personName);
  assert.equal(checkPersonName(long, { max: 120 }), null);
  assert.equal(checkPersonName('A' + 'b'.repeat(120), { max: 120 }), VALIDATION_MESSAGES.personName);
  assert.equal(personNameRe(), PERSON_NAME_RE);
  assert.equal(personNameRe(120).test('Dr. Anne-Marie O\'Neil'), true);
  assert.equal(personNameRe(120).test('Anne1'), false);
});
