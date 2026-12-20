import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSULTATION_SETTINGS_KEY,
  bookingReceivedText,
  formatBookingDate,
  formatRupees,
  newToken,
  parseConsultation,
  parseConsultationFees,
  parseFeesBody,
  paymentReceivedText,
  stateOf,
  phoneTail,
  toMyConsultation,
  tokenMatches,
  withState,
} from './lib/consultation';
import { claimSend } from './lib/consultation-notify';
import { consultationEmail } from './lib/emails/consultation-received';

/** Pure rules of the consultation module: form, fees, token, wording, state. */

const NOW = new Date('2026-12-06T06:00:00Z'); // 11:30 am, Sun 6 Dec, in India
const valid = {
  name: 'Asha',
  phone: '98765 43210',
  visitType: 'new',
  concern: 'Back pain',
  location: 'Indiranagar',
  preferredDate: '2026-12-22',
};

const okData = (body: unknown, now = NOW) => {
  const r = parseConsultation(body, now);
  assert.equal(r.kind, 'ok', JSON.stringify(r));
  return (r as Extract<typeof r, { kind: 'ok' }>).data;
};
const invalidFields = (body: unknown, now = NOW) => {
  const r = parseConsultation(body, now);
  assert.equal(r.kind, 'invalid');
  return (r as Extract<typeof r, { kind: 'invalid' }>).fields;
};

test('phone shapes all normalise to the same number', () => {
  for (const phone of ['98765 43210', '+91 98765 43210', '098765-43210', '919876543210']) {
    assert.equal(okData({ ...valid, phone }).phone, '919876543210');
  }
  assert.deepEqual(invalidFields({ ...valid, phone: '12345' }), ['phone']);
});

test('date window: today to day 90 in India time', () => {
  // 18:29 UTC on 6 Dec is 23:59 IST on 6 Dec; one minute later it is 7 Dec in India.
  const beforeMidnight = new Date('2026-12-06T18:29:00Z');
  const afterMidnight = new Date('2026-12-06T18:31:00Z');
  assert.equal(okData({ ...valid, preferredDate: '2026-12-06' }, beforeMidnight).preferredDate, '2026-12-06');
  assert.deepEqual(invalidFields({ ...valid, preferredDate: '2026-12-06' }, afterMidnight), ['preferredDate']);
  assert.equal(okData({ ...valid, preferredDate: '2026-12-07' }, afterMidnight).preferredDate, '2026-12-07');
  assert.deepEqual(invalidFields({ ...valid, preferredDate: '2026-12-05' }), ['preferredDate']);
  assert.equal(okData({ ...valid, preferredDate: '2027-03-06' }).preferredDate, '2027-03-06'); // day 90
  assert.deepEqual(invalidFields({ ...valid, preferredDate: '2027-03-07' }), ['preferredDate']); // day 91
  assert.deepEqual(invalidFields({ ...valid, preferredDate: '2026-02-30' }), ['preferredDate']);
  assert.deepEqual(invalidFields({ ...valid, preferredDate: '22/12/2026' }), ['preferredDate']);
  const { preferredDate: _d, ...noDate } = valid;
  assert.deepEqual(invalidFields(noDate), ['preferredDate']);
});

test('email: empty or absent means none, a bad one is invalid', () => {
  assert.equal(okData({ ...valid, email: '' }).email, undefined);
  assert.equal(okData(valid).email, undefined);
  assert.equal(okData({ ...valid, email: ' Asha@Example.com ' }).email, 'asha@example.com');
  assert.deepEqual(invalidFields({ ...valid, email: 'nope' }), ['email']);
});

test('honeypot: filled is recognised even when the rest is invalid; empty passes and is not returned', () => {
  assert.deepEqual(parseConsultation({ ...valid, website: 'http://spam' }, NOW), { kind: 'honeypot' });
  assert.deepEqual(parseConsultation({ website: 'x' }, NOW), { kind: 'honeypot' });
  const data = okData({ ...valid, website: '' });
  assert.equal('website' in data, false);
});

test('fields, limits and strictness', () => {
  const data = okData({ ...valid, visitType: 'followup', note: ' hello ', heardFrom: 'Google' });
  assert.equal(data.visitType, 'followup');
  assert.equal(data.note, 'hello');
  assert.equal(data.heardFrom, 'Google');
  assert.deepEqual(invalidFields({ ...valid, visitType: 'other' }), ['visitType']);
  assert.deepEqual(invalidFields({ ...valid, name: '  ' }), ['name']);
  assert.deepEqual(invalidFields({ ...valid, name: 'x'.repeat(81) }), ['name']);
  assert.deepEqual(invalidFields({ ...valid, concern: '' }), ['concern']);
  assert.deepEqual(invalidFields({ ...valid, concern: 'x'.repeat(121) }), ['concern']);
  assert.deepEqual(invalidFields({ ...valid, note: 'x'.repeat(501) }), ['note']);
  assert.deepEqual(invalidFields({ ...valid, location: '' }), ['location']);
  assert.deepEqual(invalidFields({ ...valid, heardFrom: 'x'.repeat(81) }), ['heardFrom']);
  assert.deepEqual(invalidFields({ ...valid, amount: 1 }), ['body']);
  assert.deepEqual(invalidFields('nope'), ['body']);
});

test('fees', () => {
  assert.equal(CONSULTATION_SETTINGS_KEY, 'consultation');
  assert.deepEqual(parseConsultationFees({ clinicFee: 50000, onlineFee: 40000 }), { clinicFee: 50000, onlineFee: 40000 });
  assert.deepEqual(parseConsultationFees({ clinicFee: 40000, onlineFee: 40000 }), { clinicFee: 40000, onlineFee: 40000 });
  assert.equal(parseConsultationFees({ clinicFee: 40000, onlineFee: 50000 }), null);
  assert.equal(parseConsultationFees({ clinicFee: 50000, onlineFee: 0 }), null);
  assert.equal(parseConsultationFees({ clinicFee: '50000', onlineFee: '40000' }), null);
  assert.equal(parseConsultationFees({ clinicFee: 500.5, onlineFee: 400 }), null);
  assert.equal(parseConsultationFees({ clinicFee: 10_000_001, onlineFee: 400 }), null);
  assert.deepEqual(parseConsultationFees({ clinicFee: 10_000_000, onlineFee: 400 }), { clinicFee: 10_000_000, onlineFee: 400 });
  assert.equal(parseConsultationFees(null), null);
  assert.equal(parseConsultationFees({ clinicFee: 50000 }), null);
});

test('fees: the online fee is at least 100 paise (Razorpay refuses smaller orders)', () => {
  assert.equal(parseConsultationFees({ clinicFee: 50000, onlineFee: 99 }), null);
  assert.equal(parseConsultationFees({ clinicFee: 50000, onlineFee: 1 }), null);
  assert.deepEqual(parseConsultationFees({ clinicFee: 50000, onlineFee: 100 }), { clinicFee: 50000, onlineFee: 100 });
  assert.equal(parseFeesBody({ clinicFee: 50000, onlineFee: 50 }), null);
});

test('token round trip and mismatch', () => {
  const a = newToken();
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
  assert.equal(tokenMatches(a.token, a.hash), true);
  assert.equal(tokenMatches(newToken().token, a.hash), false);
  assert.equal(tokenMatches('', a.hash), false);
  assert.equal(tokenMatches(a.token, 'abc'), false);
  assert.notEqual(newToken().token, a.token);
});

test('formatting', () => {
  assert.equal(formatRupees(40000), '₹400');
  assert.equal(formatRupees(129950), '₹1,299.50');
  assert.equal(formatRupees(10_000_000), '₹1,00,000');
  assert.equal(formatRupees(105), '₹1.05');
  assert.equal(formatBookingDate('2026-12-22'), '22 Dec 2026');
  assert.equal(formatBookingDate('2027-01-05'), '5 Jan 2027');
});

test('message texts match the design note', () => {
  assert.equal(
    bookingReceivedText({ location: 'Indiranagar', date: '22 Dec 2026' }),
    'Your booking with Keva Ayurveda at Indiranagar for 22 Dec 2026 is received. Our assistant will contact you shortly.',
  );
  assert.equal(
    paymentReceivedText({ amount: '₹400', location: 'Indiranagar', date: '22 Dec 2026' }),
    'We received your payment of ₹400. Your booking with Keva Ayurveda at Indiranagar for 22 Dec 2026 is received. Our assistant will contact you shortly.',
  );
});

test('whatsappUpdates: a boolean, optional; only false is kept in the state, and it survives a state change', () => {
  assert.equal(okData({ ...valid, whatsappUpdates: false }).whatsappUpdates, false);
  assert.equal(okData({ ...valid, whatsappUpdates: true }).whatsappUpdates, true);
  assert.equal(okData(valid).whatsappUpdates, undefined);
  assert.deepEqual(invalidFields({ ...valid, whatsappUpdates: 'no' }), ['whatsappUpdates']);
  const off = stateOf({ _consultation: { payment: 'pending', sent: [], whatsapp: false } });
  assert.deepEqual(off, { payment: 'pending', sent: [], whatsapp: false });
  assert.deepEqual(stateOf(withState({}, { ...off!, payment: 'paid', amount: 40000 })), {
    payment: 'paid',
    amount: 40000,
    sent: [],
    whatsapp: false,
  });
  assert.deepEqual(stateOf({ _consultation: { payment: 'pending', sent: [], whatsapp: true } }), { payment: 'pending', sent: [] });
});

test('userId: kept in the state through a change; toMyConsultation shows a signed-in booking in full, a phone match without the concern', () => {
  const state = stateOf({ _consultation: { payment: 'pending', sent: [], userId: 'u-1' } });
  assert.deepEqual(state, { payment: 'pending', sent: [], userId: 'u-1' });
  assert.equal(stateOf(withState({}, { ...state!, payment: 'paid', amount: 40000 }))?.userId, 'u-1');
  assert.equal(stateOf({ _consultation: { payment: 'pending', sent: [], userId: 7 } })?.userId, undefined);
  assert.deepEqual(invalidFields({ ...valid, userId: 'u-1' }), ['body']);
  const row = {
    id: 'a-1',
    source: 'website',
    phone: '919876543210',
    waUserId: null,
    location: 'Indiranagar',
    preferredDate: '2026-12-22',
    topic: 'Back pain',
    status: 'confirmed',
    answers: { visitType: 'new', note: 'private', _consultation: { payment: 'paid', amount: 40000, sent: [], userId: 'u-1' } },
    confirmedFor: new Date('2026-12-22T05:00:00Z'),
    createdAt: new Date('2026-12-19T04:30:00Z'),
  };
  const full = {
    id: 'a-1',
    source: 'website',
    limited: false,
    location: 'Indiranagar',
    preferredDate: '2026-12-22',
    visitType: 'new',
    concern: 'Back pain',
    status: 'confirmed',
    payment: 'paid',
    amount: 40000,
    confirmedFor: '2026-12-22T05:00:00.000Z',
    createdAt: '2026-12-19T04:30:00.000Z',
  };
  // Booked while signed in: everything, whatever phone the account has.
  assert.deepEqual(toMyConsultation(row, { userId: 'u-1', phone: null }), full);
  // The same row seen by another account that only shares the phone: no concern, no visit type.
  assert.deepEqual(toMyConsultation(row, { userId: 'u-2', phone: '+91 98765 43210' }), {
    ...full,
    limited: true,
    visitType: null,
    concern: '',
  });
});

test('toMyConsultation: a WhatsApp booking from the account\'s verified number is full; other sources and numbers are limited', () => {
  const row = {
    id: 'a-2',
    source: 'whatsapp',
    phone: null,
    waUserId: '919876543210',
    location: 'Mysore',
    preferredDate: null,
    topic: 'Skin Care',
    status: 'new',
    answers: { visitType: 'followup' },
    confirmedFor: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
  };
  const mine = toMyConsultation(row, { userId: 'u-1', phone: '919876543210' });
  assert.equal(mine.limited, false);
  assert.equal(mine.concern, 'Skin Care');
  assert.equal(mine.visitType, 'followup');
  assert.equal(mine.payment, null);
  assert.equal(toMyConsultation(row, { userId: 'u-1', phone: '919999900000' }).limited, true);
  assert.equal(toMyConsultation(row, { userId: 'u-1', phone: null }).concern, '');
  for (const source of ['chatbot', 'website']) {
    const other = toMyConsultation({ ...row, source, phone: '919876543210' }, { userId: 'u-1', phone: '919876543210' });
    assert.equal(other.limited, true, source);
    assert.equal(other.concern, '', source);
  }
  assert.equal(phoneTail('+91 98765-43210'), '9876543210');
  assert.equal(phoneTail('12345'), null);
});

test('state: read, write, keep other keys', () => {
  assert.equal(stateOf(null), null);
  assert.equal(stateOf({}), null);
  assert.equal(stateOf({ _consultation: { payment: 'bogus', sent: [] } }), null);
  const answers = { visitType: 'new', note: 'n', _notifications: [{ a: 1 }] };
  const next = withState(answers, { payment: 'pending', amount: 40000, sent: ['booking_received'] });
  assert.equal(next.visitType, 'new');
  assert.equal(next.note, 'n');
  assert.deepEqual(next._notifications, [{ a: 1 }]);
  assert.deepEqual(stateOf(next), { payment: 'pending', amount: 40000, sent: ['booking_received'] });
  assert.equal('_consultation' in answers, false);
  assert.deepEqual(stateOf({ _consultation: { payment: 'paid', sent: ['x', 'payment_received'] } }), {
    payment: 'paid',
    sent: ['payment_received'],
  });
  assert.deepEqual(withState(null, { payment: 'unpaid', sent: [] }), { _consultation: { payment: 'unpaid', sent: [] } });
});

test('state: refunded is a payment state and keeps amount and sent', () => {
  assert.deepEqual(stateOf({ _consultation: { payment: 'refunded', amount: 40000, sent: ['payment_received'] } }), {
    payment: 'refunded',
    amount: 40000,
    sent: ['payment_received'],
  });
});

// ---- Messages: sent once, and no health data in the email ----

test('claimSend records a kind once, then returns null', () => {
  const state = { payment: 'pending' as const, sent: [] };
  const first = claimSend(state, 'booking_received');
  assert.deepEqual(first, { payment: 'pending', sent: ['booking_received'] });
  assert.equal(claimSend(first!, 'booking_received'), null);
  assert.deepEqual(state.sent, []); // the input is not mutated
  // The other kind is still claimable, and keeps amount and payment.
  const paid = { payment: 'paid' as const, amount: 40000, sent: ['booking_received' as const] };
  assert.deepEqual(claimSend(paid, 'payment_received'), {
    payment: 'paid',
    amount: 40000,
    sent: ['booking_received', 'payment_received'],
  });
});

test('booking email names the place and date, and carries no concern or note', () => {
  const mail = consultationEmail('booking_received', { name: 'Asha', location: 'Indiranagar', date: '22 Dec 2026' });
  assert.equal(mail.subject, 'We received your booking');
  for (const part of [mail.text, mail.html]) {
    assert.match(part, /Indiranagar/);
    assert.match(part, /22 Dec 2026/);
    assert.match(part, /Asha/);
    for (const secret of ['Back pain', 'knee surgery', 'followup']) assert.doesNotMatch(part, new RegExp(secret, 'i'));
  }
});

test('payment email states the amount', () => {
  const mail = consultationEmail('payment_received', {
    name: 'Asha',
    location: 'Indiranagar',
    date: '22 Dec 2026',
    amount: formatRupees(40000),
  });
  assert.equal(mail.subject, 'We received your payment');
  assert.match(mail.text, /₹400/);
  assert.match(mail.html, /₹400/);
});

test('email html escapes the name', () => {
  const mail = consultationEmail('booking_received', { name: '<b>x</b>', location: 'A', date: 'B' });
  assert.doesNotMatch(mail.html, /<b>x<\/b>/);
});

// ---- Admin fees body (PUT /v1/admin/consultation/fees) ----

test('parseFeesBody accepts two whole-paise fees with online <= clinic', () => {
  assert.deepEqual(parseFeesBody({ clinicFee: 50000, onlineFee: 40000 }), { clinicFee: 50000, onlineFee: 40000 });
  assert.deepEqual(parseFeesBody({ clinicFee: 40000, onlineFee: 40000 }), { clinicFee: 40000, onlineFee: 40000 });
});

test('parseFeesBody rejects online above clinic, zero, negatives, fractions and strings', () => {
  assert.equal(parseFeesBody({ clinicFee: 40000, onlineFee: 50000 }), null);
  assert.equal(parseFeesBody({ clinicFee: 50000, onlineFee: 0 }), null);
  assert.equal(parseFeesBody({ clinicFee: -50000, onlineFee: -40000 }), null);
  assert.equal(parseFeesBody({ clinicFee: 50000, onlineFee: -1 }), null);
  assert.equal(parseFeesBody({ clinicFee: 500.5, onlineFee: 400 }), null);
  assert.equal(parseFeesBody({ clinicFee: '50000', onlineFee: '40000' }), null);
  assert.equal(parseFeesBody({ clinicFee: 10_000_001, onlineFee: 400 }), null);
});

test('parseFeesBody rejects extra keys (an amount cannot ride along) and non-objects', () => {
  assert.equal(parseFeesBody({ clinicFee: 50000, onlineFee: 40000, amount: 1 }), null);
  assert.equal(parseFeesBody({ clinicFee: 50000 }), null);
  assert.equal(parseFeesBody(null), null);
  assert.equal(parseFeesBody([]), null);
});

test('stateOf: a chat booking offered payment, and the WhatsApp reminder flag', () => {
  assert.equal(stateOf({ _consultation: { payment: 'offered', sent: [] } })?.payment, 'offered');
  assert.equal(stateOf({ _consultation: { payment: 'offered', sent: [], reminded: true } })?.reminded, true);
  assert.equal(stateOf({ _consultation: { payment: 'offered', sent: [], reminded: 'yes' } })?.reminded, undefined);
  // withState writes back only what stateOf returned, so the flag must survive a round trip.
  const state = stateOf({ _consultation: { payment: 'offered', sent: [], reminded: true } })!;
  assert.equal(stateOf(withState({}, state))?.reminded, true);
});
