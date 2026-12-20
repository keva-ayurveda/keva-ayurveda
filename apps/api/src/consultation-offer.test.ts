import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateOf, withState, type ConsultationInput, type ConsultationState } from './lib/consultation';
import {
  ALREADY_PAID_TEXT,
  appointmentIdFromReplyId,
  inHumanMode,
  linkAnswer,
  offerMessages,
  parseHeard,
  heardFromReplyId,
  heardQuestion,
  heardReplyId,
  payAtCentreReplyId,
  payAtCentreText,
  reminderDue,
  reminderText,
  thanksDue,
  withinReplyWindow,
  isLinkExpired,
  linkDetails,
  linkUpdateValues,
  offeredAnswers,
  offerSaving,
  payAtCentreDecision,
  payLinkToken,
  payLinkTokenOpens,
  payLinkUrl,
} from './lib/consultation-offer';

/** Pure rules for paying a chat booking (client module, see CONSULTATION.md): the link, the offer, pay at centre. */

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER_ID = '99999999-2222-4333-8444-555555555555';
const SECRET = 's3cret';

test('payLinkToken: stable, base64url, tied to the booking and the secret', () => {
  const token = payLinkToken(ID, SECRET);
  assert.equal(token, payLinkToken(ID, SECRET));
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(token, payLinkToken(OTHER_ID, SECRET));
  assert.notEqual(token, payLinkToken(ID, 'another'));
});

test('payLinkTokenOpens: only the exact token for this booking', () => {
  const token = payLinkToken(ID, SECRET);
  assert.equal(payLinkTokenOpens(ID, token, SECRET), true);
  const last = token.at(-1) === 'A' ? 'B' : 'A';
  assert.equal(payLinkTokenOpens(ID, token.slice(0, -1) + last, SECRET), false);
  assert.equal(payLinkTokenOpens(ID, '', SECRET), false);
  assert.equal(payLinkTokenOpens(OTHER_ID, token, SECRET), false);
  assert.equal(payLinkTokenOpens(ID, token + 'x', SECRET), false);
});

test('payLinkUrl: the booking page with the link after "#", never in the query', () => {
  const token = payLinkToken(ID, SECRET);
  assert.equal(
    payLinkUrl('https://kevaayurveda.com', ID, token),
    `https://kevaayurveda.com/book-consultation#pay=${ID}.${token}`,
  );
});

test('isLinkExpired: after the preferred date (India time), unless paid', () => {
  const now = new Date('2026-12-20T06:00:00Z');
  assert.equal(isLinkExpired('2026-12-19', 'offered', now), true);
  assert.equal(isLinkExpired('2026-12-20', 'offered', now), false);
  assert.equal(isLinkExpired('2026-12-19', 'paid', now), false);
  assert.equal(isLinkExpired(null, 'offered', now), false);
  // 01:30 on the 20th in India, still the 19th in UTC.
  assert.equal(isLinkExpired('2026-12-19', 'unpaid', new Date('2026-12-19T20:00:00Z')), true);
});

const row = {
  name: 'Asha Rao',
  phone: '919876543210',
  email: null,
  topic: 'Skin Care',
  location: 'BTM Layout',
  preferredDate: '2026-12-23',
  source: 'whatsapp',
  answers: { visitType: 'new', concern: { id: 'skin', title: 'Skin Care' } },
};

test('linkDetails: a WhatsApp booking with a proven Indian mobile locks the phone', () => {
  assert.deepEqual(linkDetails(row), {
    details: {
      name: 'Asha Rao',
      phone: '9876543210',
      email: '',
      visitType: 'new',
      concern: 'Skin Care',
      location: 'BTM Layout',
      preferredDate: '2026-12-23',
    },
    phoneLocked: true,
  });
});

test('linkDetails: no phone, a phone that is not an Indian mobile, or a typed one is not locked', () => {
  const hidden = linkDetails({ ...row, phone: null });
  assert.equal(hidden.details.phone, '');
  assert.equal(hidden.phoneLocked, false);
  assert.equal(linkDetails({ ...row, phone: '12345' }).phoneLocked, false);
  assert.equal(linkDetails({ ...row, phone: '445555123456' }).phoneLocked, false);
  const chat = linkDetails({ ...row, source: 'chatbot' });
  assert.equal(chat.details.phone, '9876543210');
  assert.equal(chat.phoneLocked, false);
});

test('linkDetails: an unknown visit type and missing values come back empty', () => {
  const d = linkDetails({
    ...row,
    name: null,
    topic: null,
    location: null,
    preferredDate: null,
    answers: { visitType: 'other' },
  }).details;
  assert.equal(d.visitType, '');
  assert.equal(d.name, '');
  assert.equal(d.concern, '');
  assert.equal(d.location, '');
  assert.equal(d.preferredDate, '');
});

test('offeredAnswers: keeps the answers, adds the visit type and the offered state', () => {
  const answers = { concern: { id: 'skin', title: 'Skin Care' } };
  assert.deepEqual(offeredAnswers(answers, 'followup'), {
    concern: { id: 'skin', title: 'Skin Care' },
    visitType: 'followup',
    _consultation: { payment: 'offered', sent: [] },
  });
  assert.equal('visitType' in offeredAnswers(answers, undefined), false);
});

test('offeredAnswers: records the menu step that saved the booking, whose messages thank the customer later', () => {
  const answers = { concern: { id: 'skin', title: 'Skin Care' } };
  assert.deepEqual(offeredAnswers(answers, 'new', 'consult_booked')._consultation, {
    payment: 'offered',
    sent: [],
    node: 'consult_booked',
  });
});

test('stateOf: keeps the saving step and the thanked mark through withState; drops malformed ones', () => {
  const state: ConsultationState = { payment: 'unpaid', sent: [], node: 'consult_booked', thanked: true };
  assert.deepEqual(stateOf(withState({}, state)), state);
  assert.deepEqual(stateOf({ _consultation: { payment: 'paid', sent: [], node: 7, thanked: 'yes' } }), {
    payment: 'paid',
    sent: [],
  });
  assert.deepEqual(stateOf({ _consultation: { payment: 'paid', sent: [], node: '' } }), { payment: 'paid', sent: [] });
});

test('thanksDue: once the booking is paid or set to pay at the centre, once, and only with a saving step', () => {
  const base: ConsultationState = { payment: 'paid', sent: [], node: 'consult_booked' };
  assert.equal(thanksDue(base), true);
  assert.equal(thanksDue({ ...base, payment: 'unpaid' }), true);
  for (const payment of ['offered', 'pending', 'refunded'] as const) assert.equal(thanksDue({ ...base, payment }), false);
  assert.equal(thanksDue({ ...base, thanked: true }), false);
  assert.equal(thanksDue({ payment: 'paid', sent: [] }), false);
  assert.equal(thanksDue(null), false);
});

test('withinReplyWindow: a free-form WhatsApp message only within 23 hours of the customer last writing', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  assert.equal(withinReplyWindow(hoursAgo(1), now), true);
  assert.equal(withinReplyWindow(hoursAgo(22.9), now), true);
  assert.equal(withinReplyWindow(hoursAgo(23), now), false);
  assert.equal(withinReplyWindow(null, now), false);
});

const input: ConsultationInput = {
  name: 'Asha R',
  phone: '919000000001',
  email: 'asha@example.com',
  visitType: 'followup',
  concern: 'Hair Care',
  location: 'Bangalore - HSR Layout',
  preferredDate: '2026-12-24',
};
const offered: ConsultationState = { payment: 'offered', sent: [] };

test('linkUpdateValues: the form replaces the details, never a locked phone', () => {
  const locked = linkUpdateValues(input, { phoneLocked: true, answers: row.answers, state: offered });
  assert.equal('phone' in locked, false);
  assert.equal(locked.name, 'Asha R');
  assert.equal(locked.email, 'asha@example.com');
  assert.equal(locked.topic, 'Hair Care');
  assert.equal(locked.location, 'Bangalore - HSR Layout');
  assert.equal(locked.preferredDate, '2026-12-24');
  assert.equal(locked.answers.visitType, 'followup');
  assert.deepEqual(locked.answers.concern, { id: 'skin', title: 'Skin Care' });
  const open = linkUpdateValues(input, { phoneLocked: false, answers: row.answers, state: offered });
  assert.equal(open.phone, '919000000001');
});

test('linkUpdateValues: the WhatsApp tick and the signed-in customer land in the state', () => {
  const v = linkUpdateValues(
    { ...input, email: undefined, whatsappUpdates: false, userId: 'user-1' },
    { phoneLocked: false, answers: {}, state: offered },
  );
  assert.equal(v.email, null);
  assert.deepEqual(v.answers._consultation, { payment: 'offered', sent: [], whatsapp: false, userId: 'user-1' });
});

test('payAtCentreDecision: one change per booking, the right answer afterwards', () => {
  assert.equal(payAtCentreDecision('offered'), 'mark');
  assert.equal(payAtCentreDecision('pending'), 'mark');
  assert.equal(payAtCentreDecision('unpaid'), 'already');
  assert.equal(payAtCentreDecision('paid'), 'paid');
  assert.equal(payAtCentreDecision('refunded'), 'ignore');
  assert.equal(payAtCentreDecision(null), 'ignore');
});

test('offerSaving: clinic fee minus online fee, nothing when they are equal', () => {
  assert.equal(offerSaving({ clinicFee: 50000, onlineFee: 40000 }), 10000);
  assert.equal(offerSaving({ clinicFee: 40000, onlineFee: 40000 }), 0);
});

// ---- WhatsApp ----

const FEES = { clinicFee: 50000, onlineFee: 40000 };

test('pay-at-centre reply id: round trip, and nothing else is taken for one', () => {
  assert.equal(appointmentIdFromReplyId(payAtCentreReplyId(ID)), ID);
  assert.equal(appointmentIdFromReplyId('__clinic:abc'), null);
  assert.equal(appointmentIdFromReplyId('__menu'), null);
  assert.equal(appointmentIdFromReplyId(ID), null);
  assert.equal(appointmentIdFromReplyId(undefined), null);
});

const summary = {
  appointmentId: ID,
  concern: 'Skin Care',
  location: 'BTM Layout',
  preferredDate: '2026-12-23',
  url: `https://kevaayurveda.com/book-consultation#pay=${ID}.tok`,
};

test('offerMessages: a link button to pay online with the saving, then a pay-at-centre button', () => {
  const [link, centre] = offerMessages(summary, FEES);
  assert.ok(link && link.type === 'interactive' && link.interactive.type === 'cta_url');
  assert.equal(link.interactive.action.parameters.display_text, 'Pay ₹400 now');
  assert.equal(link.interactive.action.parameters.url, summary.url);
  assert.equal(
    link.interactive.body.text,
    'Your appointment\nSkin Care · BTM Layout\nWed, 23 Dec\n\n🏷 Save ₹100: pay ₹400 online instead of ₹500 at the centre',
  );
  assert.ok(centre && centre.type === 'interactive' && centre.interactive.type === 'button');
  assert.equal(centre.interactive.body.text, 'Prefer to pay at the centre?');
  assert.deepEqual(
    centre.interactive.action.buttons.map((b) => b.reply),
    [{ id: payAtCentreReplyId(ID), title: 'Pay at centre' }],
  );
});

test('offerMessages: equal fees show no saving', () => {
  const [link] = offerMessages(summary, { clinicFee: 40000, onlineFee: 40000 });
  assert.ok(link && link.type === 'interactive' && link.interactive.type === 'cta_url');
  assert.doesNotMatch(link.interactive.body.text, /Save/);
  assert.equal(link.interactive.action.parameters.display_text, 'Pay ₹400 now');
});

test('WhatsApp texts: pay at centre, already paid, reminder', () => {
  assert.equal(
    payAtCentreText({ location: 'BTM Layout', preferredDate: '2026-12-23' }, FEES),
    'Your appointment at BTM Layout on Wed, 23 Dec is booked. Please pay ₹500 at the centre 🙏',
  );
  assert.equal(ALREADY_PAID_TEXT, 'Your payment is already received ✅');
  assert.equal(
    reminderText({ location: 'BTM Layout', preferredDate: '2026-12-07' }),
    'Just a reminder: your appointment at BTM Layout on Mon, 07 Dec is not confirmed yet.',
  );
});

test('reminderDue: once, 2 to 22 hours after an offer nobody answered, inside the 24-hour window', () => {
  const createdAt = new Date('2026-12-20T06:00:00Z');
  const at = (minutes: number) => new Date(createdAt.getTime() + minutes * 60_000);
  const offeredState: ConsultationState = { payment: 'offered', sent: [] };
  const b = { createdAt, state: offeredState };
  const inbound = at(0);
  assert.equal(reminderDue(b, inbound, at(121)), true);
  assert.equal(reminderDue(b, inbound, at(119)), false);
  assert.equal(reminderDue(b, inbound, at(22 * 60 + 1)), false);
  assert.equal(reminderDue({ createdAt, state: { ...offeredState, reminded: true } }, inbound, at(121)), false);
  assert.equal(reminderDue({ createdAt, state: { payment: 'unpaid', sent: [] } }, inbound, at(121)), false);
  // The last message from the customer is too old for a free-form message, or unknown.
  assert.equal(reminderDue(b, at(-(23 * 60 + 1) + 121), at(121)), false);
  assert.equal(reminderDue(b, null, at(121)), false);
});

test('payAtCentreText: without a usable fees row it leaves the amount out', () => {
  assert.equal(
    payAtCentreText({ location: 'BTM Layout', preferredDate: '2026-12-23' }, null),
    'Your appointment at BTM Layout on Wed, 23 Dec is booked. Please pay at the centre 🙏',
  );
});

test('reminderDue: only during clinic hours in India, and never once the booking date has passed', () => {
  const state: ConsultationState = { payment: 'offered', sent: [] };
  // Booked at 23:00 in India (17:30 UTC) on the 20th, for the 23rd.
  const night = { createdAt: new Date('2026-12-20T17:30:00Z'), state, preferredDate: '2026-12-23' };
  assert.equal(reminderDue(night, night.createdAt, new Date('2026-12-20T19:35:00Z')), false, '01:05 in India');
  assert.equal(reminderDue(night, night.createdAt, new Date('2026-12-21T02:29:00Z')), false, '07:59 in India');
  assert.equal(reminderDue(night, night.createdAt, new Date('2026-12-21T02:31:00Z')), true, '08:01 in India');
  // Booked at 17:30 in India: 19:31 is still open, 20:01 is not.
  const evening = { createdAt: new Date('2026-12-21T12:00:00Z'), state, preferredDate: '2026-12-23' };
  assert.equal(reminderDue(evening, evening.createdAt, new Date('2026-12-21T14:01:00Z')), true);
  assert.equal(reminderDue(evening, evening.createdAt, new Date('2026-12-21T14:31:00Z')), false);
  // Booked at 18:30 for the same day: by the next morning its date has passed and the link no longer opens.
  const sameDay = { createdAt: new Date('2026-12-20T13:00:00Z'), state, preferredDate: '2026-12-20' };
  assert.equal(reminderDue(sameDay, sameDay.createdAt, new Date('2026-12-21T02:35:00Z')), false);
});

test('inHumanMode: a person has the chat until humanUntil, and the bot stays quiet', () => {
  const now = new Date('2026-12-21T06:00:00Z');
  const later = new Date(now.getTime() + 60_000);
  const earlier = new Date(now.getTime() - 60_000);
  assert.equal(inHumanMode({ mode: 'human', humanUntil: later }, now), true);
  assert.equal(inHumanMode({ mode: 'human', humanUntil: earlier }, now), false);
  assert.equal(inHumanMode({ mode: 'human', humanUntil: null }, now), false);
  assert.equal(inHumanMode({ mode: 'bot', humanUntil: later }, now), false);
});

test('linkAnswer: an open booking gets its details for the form; a paid one only what its done screen shows', () => {
  assert.deepEqual(linkAnswer(row, { payment: 'offered', sent: [] }), { ...linkDetails(row), payment: 'offered' });
  // A paid link never expires, so it must not keep handing out the phone, email and concern.
  assert.deepEqual(linkAnswer({ ...row, email: 'asha@example.com' }, { payment: 'paid', sent: [], amount: 40000 }), {
    details: {
      name: 'Asha Rao',
      phone: '',
      email: '',
      visitType: '',
      concern: '',
      location: 'BTM Layout',
      preferredDate: '2026-12-23',
    },
    phoneLocked: false,
    payment: 'paid',
    amount: 40000,
  });
});

test('linkAnswer: the thank-you texts go with the answer when the menu has them, open or paid', () => {
  const thanks = ['Thank you!', 'See you soon'];
  assert.deepEqual(linkAnswer(row, offered, thanks).thanks, thanks);
  assert.deepEqual(linkAnswer(row, { payment: 'paid', sent: [], amount: 40000 }, thanks).thanks, thanks);
  assert.equal('thanks' in linkAnswer(row, offered, []), false);
});

test('parseHeard: the booking, its token and a short answer; anything else is refused', () => {
  assert.deepEqual(parseHeard({ appointmentId: ID, token: 'abc', heard: '  Google ' }), {
    appointmentId: ID,
    token: 'abc',
    heard: 'Google',
  });
  assert.equal(parseHeard({ appointmentId: 'nope', token: 'abc', heard: 'Google' }), null);
  assert.equal(parseHeard({ appointmentId: ID, token: '', heard: 'Google' }), null);
  assert.equal(parseHeard({ appointmentId: ID, token: 'abc', heard: '   ' }), null);
  assert.equal(parseHeard({ appointmentId: ID, token: 'abc', heard: 'x'.repeat(61) }), null);
  assert.equal(parseHeard(null), null);
});

test('linkAnswer: says when the source is already known, so the page does not ask it again', () => {
  assert.equal(linkAnswer({ ...row, heardFrom: 'Google' }, offered).heard, true);
  assert.equal('heard' in linkAnswer({ ...row, heardFrom: null }, offered), false);
});

test('heard reply ids: the booking and the option round trip; anything else is not one', () => {
  const id = heardReplyId(ID, 'google');
  assert.ok(id.length <= 200, 'WhatsApp keeps row ids under 200 characters');
  assert.deepEqual(heardFromReplyId(id), { appointmentId: ID, optionId: 'google' });
  assert.equal(heardFromReplyId('google'), null);
  assert.equal(heardFromReplyId('__heard:nope:google'), null);
  assert.equal(heardFromReplyId(`__heard:${ID}:`), null);
  assert.equal(heardFromReplyId(undefined), null);
});

test('heardQuestion: the menu question as a list whose rows answer for this booking', () => {
  const msg = heardQuestion(
    {
      body: 'One last thing 🙂 How did you hear about us?',
      button: 'Choose',
      options: [
        { id: 'google', title: 'Google' },
        { id: 'social', title: 'FB / Insta' },
      ],
    },
    ID,
  );
  assert.equal(msg.type, 'interactive');
  const i = (msg as { interactive: { type: string; body: { text: string }; action: { sections: { rows: { id: string; title: string }[] }[] } } }).interactive;
  assert.equal(i.type, 'list');
  assert.equal(i.body.text, 'One last thing 🙂 How did you hear about us?');
  assert.deepEqual(i.action.sections[0]!.rows.map((r) => [r.id, r.title]), [
    [heardReplyId(ID, 'google'), 'Google'],
    [heardReplyId(ID, 'social'), 'FB / Insta'],
  ]);
});

test('stateOf: keeps the after-booking question to ask', () => {
  const state: ConsultationState = { payment: 'offered', sent: [], node: 'consult_booked', ask: 'consult_heard' };
  assert.deepEqual(stateOf(withState({}, state)), state);
});
