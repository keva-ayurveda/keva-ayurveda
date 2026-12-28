import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WHATSAPP_REMINDERS,
  MAX_NOTIFICATION_ENTRIES,
  REMINDER_WINDOW_MS,
  confirmationKey,
  decideConfirmChannel,
  dueReminders,
  fillConfirmationText,
  formatWhen,
  istDate,
  likePattern,
  notificationsOf,
  outboxIdsOf,
  parseAppointmentSearch,
  parseWebsiteAppointment,
  parseWhatsappReminders,
  reminderKey,
  reminderWindow,
  websiteAppointmentSchema,
  withNotification,
  withOutboxOutcomes,
  type AppointmentNotificationEntry,
} from './lib/appointments';
import { appointmentListQuery, appointmentPatchSchema } from './routes/admin-appointments';
import { isBeforeBookedDay, isPastConfirmation } from './lib/appointments';
import { APPOINTMENT_LOCATION_TERMS, parseLocationFilter } from './lib/appointments';

/** Pure parts of appointments: the website form, the confirm channel, wording, reminders. */

const NOW = new Date('2026-12-06T06:00:00Z'); // 11:30 am, Sun 6 Dec, in India
const HOUR = 60 * 60_000;
const valid = { name: 'Asha', phone: '98765 43210', website: '' };

// ---- website form ----

test('a filled honeypot is a silent success, whatever else the body holds', () => {
  assert.deepEqual(parseWebsiteAppointment({ ...valid, website: 'http://spam' }, NOW), { kind: 'honeypot' });
  assert.deepEqual(parseWebsiteAppointment({ website: 'x' }, NOW), { kind: 'honeypot' });
  assert.deepEqual(parseWebsiteAppointment({ ...valid, website: 0 }, NOW), { kind: 'honeypot' });
});

test('an empty or missing honeypot is a person', () => {
  const r = parseWebsiteAppointment(valid, NOW);
  assert.equal(r.kind, 'ok');
  const { website: _unused, ...noTrap } = valid;
  assert.equal(parseWebsiteAppointment(noTrap, NOW).kind, 'ok');
});

test('the phone is normalised; an unreadable one is refused', () => {
  const r = parseWebsiteAppointment(valid, NOW);
  assert.ok(r.kind === 'ok');
  assert.equal(r.data.phone, '919876543210');
  assert.deepEqual(parseWebsiteAppointment({ ...valid, phone: '12345' }, NOW), { kind: 'invalid', fields: ['phone'] });
});

test('an enquiry tag is accepted when known, refused when forged, and optional', () => {
  // appointments (Keva-owned module, see APPOINTMENTS.md)
  const tagged = parseWebsiteAppointment({ ...valid, kind: 'enquiry', tag: 'swarnabindu_dates' }, NOW);
  assert.ok(tagged.kind === 'ok');
  assert.equal(tagged.data.tag, 'swarnabindu_dates');
  assert.deepEqual(parseWebsiteAppointment({ ...valid, kind: 'enquiry', tag: 'free_poster' }, NOW), {
    kind: 'invalid',
    fields: ['tag'],
  });
  const plain = parseWebsiteAppointment({ ...valid, kind: 'enquiry' }, NOW);
  assert.ok(plain.kind === 'ok');
  assert.equal(plain.data.tag, undefined);
});

test('name is 1-80 characters after trimming', () => {
  assert.deepEqual(parseWebsiteAppointment({ ...valid, name: '   ' }, NOW), { kind: 'invalid', fields: ['name'] });
  assert.deepEqual(parseWebsiteAppointment({ ...valid, name: 'x'.repeat(81) }, NOW), { kind: 'invalid', fields: ['name'] });
  assert.equal(parseWebsiteAppointment({ ...valid, name: 'x'.repeat(80) }, NOW).kind, 'ok');
});

test('optional fields: empty strings drop out, a bad email is refused, unknown keys are refused', () => {
  const r = parseWebsiteAppointment({ ...valid, email: '', topic: ' ', location: '', preferredDate: '' }, NOW);
  assert.ok(r.kind === 'ok');
  assert.equal(r.data.email, undefined);
  assert.equal(r.data.topic, undefined);
  assert.equal(r.data.location, undefined);
  assert.equal(r.data.preferredDate, undefined);
  assert.deepEqual(parseWebsiteAppointment({ ...valid, email: 'nope' }, NOW), { kind: 'invalid', fields: ['email'] });
  assert.deepEqual(parseWebsiteAppointment({ ...valid, status: 'confirmed' }, NOW), { kind: 'invalid', fields: ['body'] });
  assert.equal(parseWebsiteAppointment(null, NOW).kind, 'invalid');
});

test('preferredDate runs from today to 90 days ahead, in India', () => {
  // 20:00 UTC on 6 Dec is already 7 Dec in India.
  const lateUtc = new Date('2026-12-06T20:00:00Z');
  assert.equal(istDate(lateUtc), '2026-12-07');
  const ok = (d: string, at = NOW) => parseWebsiteAppointment({ ...valid, preferredDate: d }, at).kind === 'ok';
  assert.equal(ok('2026-12-06'), true);
  assert.equal(ok('2026-12-05'), false);
  assert.equal(ok('2026-12-06', lateUtc), false);
  assert.equal(ok('2027-03-06'), true); // +90 days
  assert.equal(ok('2027-03-07'), false);
  assert.equal(ok('2026-02-30'), false);
  assert.equal(ok('06-12-2026'), false);
});

test('the exported schema is the one the route uses', () => {
  assert.equal(websiteAppointmentSchema(NOW).safeParse(valid).success, true);
  assert.equal(websiteAppointmentSchema(NOW).safeParse({ ...valid, website: 'x' }).success, false);
});

test('source and kind are optional: the booking form sends neither and is a website appointment', () => {
  const r = parseWebsiteAppointment(valid, NOW);
  assert.ok(r.kind === 'ok');
  assert.equal(r.data.source, 'website');
  assert.equal(r.data.kind, 'appointment');
});

test('the chat sends source chatbot, as an appointment or an enquiry', () => {
  for (const kind of ['appointment', 'enquiry'] as const) {
    for (const source of ['website', 'chatbot'] as const) {
      const r = parseWebsiteAppointment({ ...valid, source, kind }, NOW);
      assert.ok(r.kind === 'ok', `${source} ${kind}`);
      assert.equal(r.data.source, source);
      assert.equal(r.data.kind, kind);
    }
  }
  const r = parseWebsiteAppointment({ ...valid, source: 'chatbot' }, NOW);
  assert.ok(r.kind === 'ok');
  assert.equal(r.data.kind, 'appointment');
});

test('the public form cannot claim to be WhatsApp, ask for a call-back or invent a value', () => {
  for (const source of ['whatsapp', 'Chatbot', 'admin', '', null, 1]) {
    assert.deepEqual(parseWebsiteAppointment({ ...valid, source }, NOW), { kind: 'invalid', fields: ['source'] }, String(source));
  }
  for (const kind of ['callback', 'Enquiry', 'order', '', null, 1]) {
    assert.deepEqual(parseWebsiteAppointment({ ...valid, kind }, NOW), { kind: 'invalid', fields: ['kind'] }, String(kind));
  }
  // The honeypot still wins over a bad source.
  assert.deepEqual(parseWebsiteAppointment({ ...valid, source: 'whatsapp', website: 'x' }, NOW), { kind: 'honeypot' });
});

// ---- admin search ----

test('a search of digits is a phone search, whatever spacing or punctuation it was typed with', () => {
  assert.deepEqual(parseAppointmentSearch('98765'), { kind: 'phone', pattern: '%98765%' });
  // from the first digit typed, so the list narrows as the number is entered (Keva, 26 Dec 2026)
  assert.deepEqual(parseAppointmentSearch('7'), { kind: 'phone', pattern: '%7%' });
  assert.deepEqual(parseAppointmentSearch('77'), { kind: 'phone', pattern: '%77%' });
  assert.deepEqual(parseAppointmentSearch(' 98765 43210 '), { kind: 'phone', pattern: '%9876543210%' });
  assert.deepEqual(parseAppointmentSearch('[987]'), { kind: 'phone', pattern: '%987%' });
});

test('a phone search matches the stored form (919876543210) however the number was typed', () => {
  const stored = parseWebsiteAppointment(valid, NOW);
  assert.ok(stored.kind === 'ok');
  const matches = (q: string) => {
    const s = parseAppointmentSearch(q);
    assert.ok(s?.kind === 'phone', q);
    return stored.data.phone.includes(s.pattern.slice(1, -1));
  };
  for (const q of ['9876543210', '098765 43210', '+91 98765 43210', '91-98765-43210', '+91 (98765) 432-10', '43210']) {
    assert.equal(matches(q), true, q);
  }
  assert.equal(matches('9876500000'), false);
});

test('digits mixed with anything else is a text search', () => {
  assert.deepEqual(parseAppointmentSearch('Asha'), { kind: 'text', pattern: '%Asha%' });
  assert.deepEqual(parseAppointmentSearch('JP Nagar 7th'), { kind: 'text', pattern: '%JP Nagar 7th%' });
  assert.deepEqual(parseAppointmentSearch('asha@example.com'), { kind: 'text', pattern: '%asha@example.com%' });
});

test('an empty search is no search', () => {
  for (const q of [undefined, null, '', '   ']) assert.equal(parseAppointmentSearch(q), null);
});

test('wildcard characters in a search are escaped, so they match themselves only', () => {
  assert.equal(likePattern('100%'), '%100\\%%');
  assert.equal(likePattern('a_b'), '%a\\_b%');
  assert.equal(likePattern('a\\b'), '%a\\\\b%');
  assert.deepEqual(parseAppointmentSearch('%'), { kind: 'text', pattern: '%\\%%' });
  assert.deepEqual(parseAppointmentSearch('_a%\\'), { kind: 'text', pattern: '%\\_a\\%\\\\%' });
});

test('the admin list takes q, trimmed and at most 80 characters, alongside the other filters', () => {
  assert.deepEqual(appointmentListQuery.parse({}), {});
  assert.deepEqual(appointmentListQuery.parse({ q: '  asha ', status: 'new', kind: 'enquiry' }), {
    q: 'asha',
    status: 'new',
    kind: 'enquiry',
  });
  assert.equal(appointmentListQuery.safeParse({ q: 'x'.repeat(80) }).success, true);
  assert.equal(appointmentListQuery.safeParse({ q: 'x'.repeat(81) }).success, false);
});

test('the location filter: comma-separated place names, each matched inside the stored text', () => {
  assert.deepEqual(parseLocationFilter(undefined), []);
  assert.deepEqual(parseLocationFilter(' , '), []);
  assert.deepEqual(parseLocationFilter('JP Nagar'), ['%JP Nagar%']);
  // a branch and its older spelling, with duplicates and blanks dropped
  assert.deepEqual(parseLocationFilter('Hesaraghatta, Hesarghatta,,Hesaraghatta'), ['%Hesaraghatta%', '%Hesarghatta%']);
  // wildcards match themselves only
  assert.deepEqual(parseLocationFilter('50%_off'), ['%50\\%\\_off%']);
  assert.equal(parseLocationFilter('a,b,c,d,e,f,g,h').length, APPOINTMENT_LOCATION_TERMS);
  assert.deepEqual(parseLocationFilter('x'.repeat(61)), []);
});

test('the admin list takes location and a from/to date range', () => {
  assert.deepEqual(appointmentListQuery.parse({ location: 'BTM', from: '2026-12-01', to: '2026-12-31' }), {
    location: 'BTM',
    from: '2026-12-01',
    to: '2026-12-31',
  });
  assert.equal(appointmentListQuery.safeParse({ from: '01-12-2026' }).success, false);
  assert.equal(appointmentListQuery.safeParse({ location: 'x'.repeat(401) }).success, false);
});

test('the website form takes both tick boxes; anything else stays refused', () => {
  const base = { name: 'Asha', phone: '9876543210', kind: 'enquiry' };
  const ok = parseWebsiteAppointment({ ...base, contactConsent: true, whatsappUpdates: false });
  assert.equal(ok.kind, 'ok');
  if (ok.kind === 'ok') {
    assert.equal(ok.data.contactConsent, true);
    assert.equal(ok.data.whatsappUpdates, false);
  }
  assert.equal(parseWebsiteAppointment({ ...base, contactConsent: 'yes' }).kind, 'invalid');
  assert.equal(parseWebsiteAppointment({ ...base, marketing: true }).kind, 'invalid');
});

// ---- admin PATCH body ----

test('PATCH body: known statuses, an ISO time with offset, at least one field', () => {
  assert.equal(appointmentPatchSchema.safeParse({ status: 'confirmed', confirmedFor: '2026-12-07T05:30:00.000Z' }).success, true);
  assert.equal(appointmentPatchSchema.safeParse({ confirmedFor: '2026-12-07T11:00:00+05:30' }).success, true);
  assert.equal(appointmentPatchSchema.safeParse({ confirmedFor: '2026-12-07T11:00' }).success, false);
  assert.equal(appointmentPatchSchema.safeParse({ status: 'done' }).success, false);
  assert.equal(appointmentPatchSchema.safeParse({}).success, false);
  assert.equal(appointmentPatchSchema.safeParse({ answers: {} }).success, false);
  assert.equal(appointmentPatchSchema.safeParse({ assignedTo: null, note: null }).success, true);
});

test('a confirmation time earlier than the current minute is in the past; the current minute and later are not', () => {
  const now = new Date('2026-12-26T07:22:45.000Z'); // 12:52:45 pm IST
  assert.equal(isPastConfirmation(new Date('2026-12-18T04:30:00.000Z'), now), true); // a week ago
  assert.equal(isPastConfirmation(new Date('2026-12-26T07:21:00.000Z'), now), true); // one minute ago
  assert.equal(isPastConfirmation(new Date('2026-12-26T07:22:00.000Z'), now), false); // this minute, seconds dropped
  assert.equal(isPastConfirmation(new Date('2026-12-26T07:23:00.000Z'), now), false); // next minute
  assert.equal(isPastConfirmation(new Date('2026-12-27T04:30:00.000Z'), now), false); // tomorrow 10:00 IST
});

test('a confirmation may not fall on a day before the booked one, by the India calendar', () => {
  const booked = '2026-12-30';
  assert.equal(isBeforeBookedDay(new Date('2026-12-28T04:30:00.000Z'), booked), true); // 28 Dec 10:00 IST
  assert.equal(isBeforeBookedDay(new Date('2026-12-29T18:29:00.000Z'), booked), true); // 29 Dec 23:59 IST
  assert.equal(isBeforeBookedDay(new Date('2026-12-29T18:30:00.000Z'), booked), false); // 30 Dec 00:00 IST
  assert.equal(isBeforeBookedDay(new Date('2026-12-31T04:30:00.000Z'), booked), false);
  assert.equal(isBeforeBookedDay(new Date('2026-12-28T04:30:00.000Z'), null), false); // no booked date
});

// ---- confirm channel ----

test('inside 24 h of the last message the confirmation goes as a session message', () => {
  const d = decideConfirmChannel({ lastInboundAt: new Date(NOW.getTime() - 23 * HOUR), now: NOW, hasPhone: false, optedOut: false });
  assert.deepEqual(d, { channel: 'session' });
});

test('after 24 h it takes the template, which needs a phone', () => {
  const old = new Date(NOW.getTime() - 24 * HOUR);
  assert.deepEqual(decideConfirmChannel({ lastInboundAt: old, now: NOW, hasPhone: true, optedOut: false }), { channel: 'template' });
  assert.deepEqual(decideConfirmChannel({ lastInboundAt: null, now: NOW, hasPhone: true, optedOut: false }), { channel: 'template' });
  assert.deepEqual(decideConfirmChannel({ lastInboundAt: old, now: NOW, hasPhone: false, optedOut: false }), {
    channel: 'none',
    reason: 'no_phone',
  });
});

test('no menu text means the template even inside the window', () => {
  const recent = new Date(NOW.getTime() - HOUR);
  assert.deepEqual(
    decideConfirmChannel({ lastInboundAt: recent, now: NOW, hasPhone: true, optedOut: false, hasSessionText: false }),
    { channel: 'template' },
  );
});

test('opted out, not allowlisted or not configured: nothing is sent, with the reason', () => {
  const recent = new Date(NOW.getTime() - HOUR);
  const base = { lastInboundAt: recent, now: NOW, hasPhone: true, optedOut: false };
  assert.deepEqual(decideConfirmChannel({ ...base, optedOut: true }), { channel: 'none', reason: 'opted_out' });
  assert.deepEqual(decideConfirmChannel({ ...base, allowed: false }), { channel: 'none', reason: 'not_allowlisted' });
  assert.deepEqual(decideConfirmChannel({ ...base, configured: false }), { channel: 'none', reason: 'not_configured' });
});

// ---- wording ----

test('formatWhen reads in India time', () => {
  assert.equal(formatWhen(new Date('2026-12-07T05:30:00Z')), 'Mon 7 Dec, 11:00 am');
  assert.equal(formatWhen(new Date('2026-12-07T18:30:00Z')), 'Tue 8 Dec, 12:00 am');
  assert.equal(formatWhen(new Date('2026-12-07T06:35:00Z')), 'Mon 7 Dec, 12:05 pm');
  assert.equal(formatWhen(new Date('2026-12-31T13:15:00Z')), 'Thu 31 Dec, 6:45 pm');
  // Fits a 30-character template parameter.
  assert.ok(formatWhen(new Date('2026-12-30T08:59:00Z')).length <= 30);
});

test('fillConfirmationText fills both placeholders and leaves no gap without a location', () => {
  const text = 'Your appointment at {location} is confirmed for {when}.';
  assert.equal(
    fillConfirmationText(text, { location: 'City Centre', when: 'Mon 7 Dec, 11:00 am' }),
    'Your appointment at City Centre is confirmed for Mon 7 Dec, 11:00 am.',
  );
  assert.equal(
    fillConfirmationText('See you {location} on {when}!', { location: null, when: 'Mon 7 Dec, 11:00 am' }),
    'See you on Mon 7 Dec, 11:00 am!',
  );
});

// ---- answers._notifications ----

const entry = (key: string, outcome: AppointmentNotificationEntry['outcome'] = 'sent'): AppointmentNotificationEntry => ({
  key,
  kind: 'reminder',
  channel: 'template',
  outcome,
  at: NOW.toISOString(),
});

test('withNotification appends, replaces by key, keeps other answers and stays small', () => {
  const answers = { concern: { id: 'skin', title: 'Skin' } };
  let next = withNotification(answers, entry('a', 'sending'));
  assert.deepEqual(next.concern, answers.concern);
  next = withNotification(next, entry('a', 'sent'));
  assert.deepEqual(notificationsOf(next).map((e) => [e.key, e.outcome]), [['a', 'sent']]);
  for (let i = 0; i < MAX_NOTIFICATION_ENTRIES + 5; i++) next = withNotification(next, entry(`k${i}`));
  const list = notificationsOf(next);
  assert.equal(list.length, MAX_NOTIFICATION_ENTRIES);
  assert.equal(list.at(-1)?.key, `k${MAX_NOTIFICATION_ENTRIES + 4}`);
  assert.deepEqual(notificationsOf(null), []);
  assert.deepEqual(notificationsOf({ _notifications: 'x' }), []);
  assert.deepEqual(withNotification(null, entry('z'))._notifications, [entry('z')]);
});

test('a session confirmation shows its outbox row\'s live status; other entries and answers stay as they are', () => {
  const session: AppointmentNotificationEntry = {
    key: 'confirm:x', kind: 'confirmation', channel: 'session', outcome: 'queued', outboxId: 'ob-1', at: NOW.toISOString(),
  };
  const answers = withNotification(withNotification({ concern: 'skin' }, entry('r1')), session);
  assert.deepEqual(outboxIdsOf([{ answers }, { answers: null }]), ['ob-1']);

  const delivered = withOutboxOutcomes(answers, new Map([['ob-1', 'delivered']]));
  assert.deepEqual(notificationsOf(delivered).map((e) => [e.key, e.outcome]), [['r1', 'sent'], ['confirm:x', 'delivered']]);
  assert.equal((delivered as { concern?: string }).concern, 'skin');
  assert.equal(notificationsOf(withOutboxOutcomes(answers, new Map([['ob-1', 'failed']]))).at(-1)?.outcome, 'failed');

  // No row, an unknown status, or nothing to look up: unchanged (the same object).
  assert.equal(withOutboxOutcomes(answers, new Map()), answers);
  assert.equal(withOutboxOutcomes(answers, new Map([['ob-1', 'weird']])), answers);
  assert.equal(withOutboxOutcomes(null, new Map([['ob-1', 'sent']])), null);
});

test('confirmation and reminder keys carry the appointment time', () => {
  const at = new Date('2026-12-07T05:30:00Z');
  assert.equal(confirmationKey(at), 'confirm:2026-12-07T05:30:00.000Z');
  assert.equal(reminderKey(24, at), 'reminder:24:2026-12-07T05:30:00.000Z');
});

// ---- reminders ----

test('reminder settings default to off with 24 h, and malformed values fall back', () => {
  assert.deepEqual(DEFAULT_WHATSAPP_REMINDERS, { enabled: false, hoursBefore: [24] });
  assert.deepEqual(parseWhatsappReminders(undefined), { enabled: false, hoursBefore: [24] });
  assert.deepEqual(parseWhatsappReminders({ enabled: true }), { enabled: true, hoursBefore: [24] });
  assert.deepEqual(parseWhatsappReminders({ enabled: true, hoursBefore: [2, 24, 2] }), { enabled: true, hoursBefore: [24, 2] });
  assert.deepEqual(parseWhatsappReminders({ enabled: 'yes' }), { enabled: false, hoursBefore: [24] });
  assert.deepEqual(parseWhatsappReminders({ enabled: true, hoursBefore: [0] }), { enabled: false, hoursBefore: [24] });
  assert.deepEqual(parseWhatsappReminders({ enabled: true, hoursBefore: [] }), { enabled: false, hoursBefore: [24] });
});

test('a reminder for h is due while the appointment is at most h and more than h − 1 hours away', () => {
  const none = new Set<string>();
  const at = (h: number) => new Date(NOW.getTime() + h * HOUR);
  assert.deepEqual(dueReminders(at(24), NOW, [24], none), [{ hours: 24, key: reminderKey(24, at(24)) }]); // end is inclusive
  assert.equal(dueReminders(new Date(at(24).getTime() + 1), NOW, [24], none).length, 0); // not yet: more than 24 h away
  assert.equal(dueReminders(at(23.5), NOW, [24], none).length, 1);
  assert.equal(dueReminders(new Date(at(23).getTime() + 1), NOW, [24], none).length, 1);
  assert.equal(dueReminders(at(23), NOW, [24], none).length, 0); // start is exclusive
  assert.equal(dueReminders(at(2), NOW, [24], none).length, 0);
  assert.equal(dueReminders(at(-1), NOW, [1], none).length, 0); // never for a time already past
});

test('reminder timing over successive job runs: first run inside the window sends, late confirms get none', () => {
  const appt = new Date(NOW.getTime() + 30 * HOUR);
  const runs = Array.from({ length: 12 * 6 }, (_, i) => new Date(NOW.getTime() + i * 10 * 60_000)); // every 10 min, 12 h
  const logged = new Set<string>();
  const sentAt: Date[] = [];
  for (const run of runs) {
    for (const due of dueReminders(appt, run, [24], logged)) {
      logged.add(due.key);
      sentAt.push(run);
    }
  }
  assert.equal(sentAt.length, 1); // the per-key log keeps it to one
  assert.equal(sentAt[0]!.getTime(), NOW.getTime() + 6 * HOUR); // the first run once it is ≤ 24 h away

  // Confirmed 23.5 h ahead (already inside the window): reminded on the next run.
  const soon = new Date(NOW.getTime() + 23.5 * HOUR);
  assert.equal(dueReminders(soon, NOW, [24], new Set()).length, 1);
  // Confirmed 22 h ahead (less than h − 1): no 24 h reminder on this run or any later one.
  const late = new Date(NOW.getTime() + 22 * HOUR);
  assert.equal(runs.some((run) => dueReminders(late, run, [24], new Set()).length > 0), false);
});

test('a reminder already logged is not due again; a rescheduled time gets a fresh key', () => {
  const at = new Date(NOW.getTime() + 24 * HOUR);
  assert.equal(dueReminders(at, NOW, [24], new Set([reminderKey(24, at)])).length, 0);
  const moved = new Date(at.getTime() - 30 * 60_000);
  assert.equal(dueReminders(moved, NOW, [24], new Set([reminderKey(24, at)])).length, 1);
});

test('several hours: each has its own window and key', () => {
  const in2h = new Date(NOW.getTime() + 2 * HOUR);
  assert.deepEqual(dueReminders(in2h, NOW, [24, 2], new Set()), [{ hours: 2, key: reminderKey(2, in2h) }]);
  assert.deepEqual(dueReminders(in2h, new Date(NOW.getTime() - 22 * HOUR), [24, 2], new Set()), [
    { hours: 24, key: reminderKey(24, in2h) },
  ]);
  const w = reminderWindow(NOW, 2);
  assert.equal(w.from.getTime(), NOW.getTime() + 2 * HOUR - REMINDER_WINDOW_MS); // exclusive
  assert.equal(w.to.getTime(), NOW.getTime() + 2 * HOUR); // inclusive
});
