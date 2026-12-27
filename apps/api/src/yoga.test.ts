import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enrolInput, learnerVisibleEnrolment, verifyInput } from './lib/yoga';
import { canGoLive, changedPatientFields, wouldBreakSelling, cancelInput, courseCreateInput, coursePatchInput, paymentListQuery, resendInput } from './lib/yoga-admin';
import { toCourseSummary } from './lib/yoga-course';

/** Pure rules of the yoga module: request bodies and the course summary. */

test('verifyInput', () => {
  const id = '3f8c1d52-7a6e-4b1c-9d0e-2a5b6c7d8e9f';
  const v = { paymentId: id, razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' };
  assert.equal(verifyInput.safeParse(v).success, true);
  assert.equal(verifyInput.safeParse({ ...v, razorpayOrderId: '' }).success, false);
  assert.equal(verifyInput.safeParse({ ...v, razorpayOrderId: 'x'.repeat(65) }).success, false);
  assert.equal(verifyInput.safeParse({ ...v, razorpaySignature: 'x'.repeat(257) }).success, false);
  assert.equal(verifyInput.safeParse({ ...v, extra: 1 }).success, false);
});

test('learnerVisibleEnrolment: a pending enrolment is none; active and cancelled rows stay visible', () => {
  assert.equal(learnerVisibleEnrolment(null), null);
  assert.equal(learnerVisibleEnrolment(undefined), null);
  assert.equal(learnerVisibleEnrolment({ status: 'pending' }), null);
  const active = { status: 'active' };
  assert.equal(learnerVisibleEnrolment(active), active);
  const cancelled = { status: 'cancelled' };
  assert.equal(learnerVisibleEnrolment(cancelled), cancelled);
});

// ---- Admin request bodies ----

const CAT = '3f2b8c1e-1111-4222-8333-444455556666';

test('course bodies: create needs a slug and category, patch cannot be empty', () => {
  assert.equal(courseCreateInput.safeParse({ slug: 'a-b', title: 'T', categoryId: CAT }).success, true);
  assert.equal(courseCreateInput.safeParse({ slug: 'Bad Slug', title: 'T', categoryId: CAT }).success, false);
  assert.equal(coursePatchInput.safeParse({}).success, false);
});

test('coursePatchInput: price is integer paise in (0, 10 000 000] or null; aurevaCourseId is lowercase snake', () => {
  assert.equal(coursePatchInput.safeParse({ price: 199900, aurevaCourseId: 'meru_dhanda' }).success, true);
  assert.equal(coursePatchInput.safeParse({ price: null, aurevaCourseId: null }).success, true);
  assert.equal(coursePatchInput.safeParse({ price: 10_000_000 }).success, true);
  for (const bad of [{ price: 0 }, { price: 1.5 }, { price: -1 }, { price: 10_000_001 }, { aurevaCourseId: 'Meru-Dhanda' }, { aurevaCourseId: '' }, { aurevaCourseId: 'a'.repeat(65) }])
    assert.equal(coursePatchInput.safeParse(bad).success, false);
  // Lesson and price-option fields are gone.
  assert.equal(coursePatchInput.safeParse({ lessons: [] }).success, false);
  assert.equal(courseCreateInput.safeParse({ slug: 'a-b', title: 'T', categoryId: CAT, price: 5000, aurevaCourseId: 'x1' }).success, true);
});

test('canGoLive needs both a price above zero and an Aureva course id', () => {
  assert.equal(canGoLive({ price: 199900, aurevaCourseId: 'meru_dhanda' }), true);
  assert.equal(canGoLive({ price: null, aurevaCourseId: 'meru_dhanda' }), false);
  assert.equal(canGoLive({ price: 0, aurevaCourseId: 'meru_dhanda' }), false);
  assert.equal(canGoLive({ price: 199900, aurevaCourseId: null }), false);
  assert.equal(canGoLive({ price: 199900, aurevaCourseId: '' }), false);
});

test('paymentListQuery: status and aureva are enumerated, q is at most 100 characters', () => {
  assert.equal(paymentListQuery.safeParse({}).success, true);
  assert.equal(paymentListQuery.safeParse({ q: 'a'.repeat(100), status: 'captured', aureva: 'failed', courseId: CAT }).success, true);
  for (const a of ['none', 'pending', 'enrolled', 'already_enrolled', 'failed']) assert.equal(paymentListQuery.safeParse({ aureva: a }).success, true);
  assert.equal(paymentListQuery.safeParse({ aureva: 'sent' }).success, false);
  assert.equal(paymentListQuery.safeParse({ status: 'refunded' }).success, false);
  assert.equal(paymentListQuery.safeParse({ q: 'a'.repeat(101) }).success, false);
});

test('resendInput: optional name/email/phone with the enrol rules; lower-cases the email; refuses extra keys', () => {
  assert.deepEqual(resendInput.parse({}), {});
  assert.deepEqual(resendInput.parse({ email: ' A@B.Com ' }), { email: 'a@b.com' });
  assert.equal(resendInput.safeParse({ name: 'A' }).success, false);
  assert.equal(resendInput.safeParse({ phone: 'call me' }).success, false);
  assert.equal(resendInput.safeParse({ phone: '+91 98765 43210' }).success, true);
  assert.equal(resendInput.safeParse({ email: 'a@b.com', extra: 1 }).success, false);
});

test('cancelInput: a reason of 1 to 500 characters', () => {
  assert.equal(cancelInput.safeParse({ reason: 'refunded' }).success, true);
  assert.equal(cancelInput.safeParse({ reason: '  ' }).success, false);
  assert.equal(cancelInput.safeParse({ reason: 'x'.repeat(501) }).success, false);
  assert.equal(cancelInput.safeParse({}).success, false);
});

// ---- Aureva selling-only module ----

test('enrolInput: trims and lower-cases the email; refuses a bad email, a 1-letter name, extra keys, an amount, an unusable phone', () => {
  const parsed = enrolInput.parse({ courseSlug: 'meru-dhanda', name: ' A B ', email: ' A@B.Com ', phone: '+91 98765 43210' });
  assert.equal(parsed.email, 'a@b.com');
  assert.equal(parsed.name, 'A B');
  for (const bad of [{ email: 'a@' }, { name: 'A' }, { amount: 100 }, { phone: 'call me' }, { phone: '123' }, { phone: '+++-- ---' }, { courseSlug: '' }])
    assert.equal(enrolInput.safeParse({ courseSlug: 's', name: 'A B', email: 'a@b.com', phone: '9876543210', ...bad }).success, false);
});

test('enrolInput: months default to 1, take 1 to 12 whole months, and a renewal may leave the patient details out', () => {
  assert.equal(enrolInput.parse({ courseSlug: 's', name: 'A B', email: 'a@b.com', phone: '9876543210' }).months, 1);
  assert.equal(enrolInput.parse({ courseSlug: 's', months: 3 }).months, 3);
  assert.equal(enrolInput.parse({ courseSlug: 's' }).name, undefined);
  for (const months of [0, 13, 1.5, -1, '2']) assert.equal(enrolInput.safeParse({ courseSlug: 's', months }).success, false);
});

test('toCourseSummary: enrollable needs live + aureva id + price > 0, and hides the aureva id', () => {
  const base = { slug: 's', title: 't', subtitle: null, description: null, keywords: null, lengthDays: 30, status: 'live', price: 199900, aurevaCourseId: 'x' };
  assert.equal(toCourseSummary(base).enrollable, true);
  for (const o of [{ status: 'coming_soon' }, { price: null }, { price: 0 }, { aurevaCourseId: null }])
    assert.equal(toCourseSummary({ ...base, ...o }).enrollable, false);
  assert.equal('aurevaCourseId' in toCourseSummary(base), false);
  assert.equal(toCourseSummary(base).price, 199900);
});

test('changedPatientFields: names only the fields that really differ (email by case, phone by Aureva format)', () => {
  const before = { patientName: 'Asha Rao', patientEmail: 'asha@x.com', patientPhone: '9876543210' };
  assert.deepEqual(changedPatientFields(before, {}), []);
  assert.deepEqual(changedPatientFields(before, { name: 'Asha Rao', email: 'asha@x.com', phone: '9876543210' }), []);
  assert.deepEqual(changedPatientFields(before, { name: 'Asha R' }), ['name']);
  assert.deepEqual(changedPatientFields(before, { email: 'ASHA@x.com' }), []);
  assert.deepEqual(changedPatientFields(before, { email: 'asha@y.com' }), ['email']);
  assert.deepEqual(changedPatientFields(before, { phone: '+91 98765 43210' }), []);
  assert.deepEqual(changedPatientFields(before, { phone: '09876543211' }), ['phone']);
  assert.deepEqual(changedPatientFields({ patientName: null, patientEmail: null, patientPhone: null }, { name: 'Asha Rao', phone: '9876543210' }), ['name', 'phone']);
});

test('wouldBreakSelling: only a save that touches status, price or aurevaCourseId and leaves a live course unsellable', () => {
  const live = { status: 'live', price: 199900, aurevaCourseId: 'x1' };
  assert.equal(wouldBreakSelling(live, { title: 'New' }), false);
  assert.equal(wouldBreakSelling(live, { price: null }), true);
  assert.equal(wouldBreakSelling(live, { price: 0 }), true);
  assert.equal(wouldBreakSelling(live, { aurevaCourseId: null }), true);
  assert.equal(wouldBreakSelling(live, { price: 5000 }), false);
  assert.equal(wouldBreakSelling({ ...live, price: null }, { status: 'live' }), true);
  assert.equal(wouldBreakSelling({ ...live, price: null }, { status: 'hidden' }), false);
  assert.equal(wouldBreakSelling({ status: 'hidden', price: null, aurevaCourseId: null }, { status: 'live' }), true);
  assert.equal(wouldBreakSelling({ status: 'hidden', price: null, aurevaCourseId: null }, { price: 5000 }), false);
  // An old live course without a price can still have its title edited.
  assert.equal(wouldBreakSelling({ ...live, price: null }, { title: 'New' }), false);
});
