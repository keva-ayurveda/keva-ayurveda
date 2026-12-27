/** Yoga messages (Keva-owned; see YOGA.md rule 15): reminder days, skip rules, template values, the reminder email. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysLeft, dueExpiryReminder, renewable, reminderKey, accessEndsAt } from './lib/yoga-aureva-rules';
import { purchaseParams, reminderParams, yogaWhatsappSkip } from './lib/yoga-notify';
import { renderYogaReminder, whenEnds } from './lib/emails/yoga-reminder';

// 4 Feb 2027, 15:00 in India (09:30 UTC): access bought on 1 Jan 2027 at 15:00 for one month.
const endsAt = new Date('2027-02-04T09:30:00Z');
const ist = (s: string) => new Date(`${s}+05:30`);
const none = new Set<string>();

test('days left count India calendar days, whatever the hour', () => {
  assert.equal(accessEndsAt(ist('2027-01-01T15:00:00'), 1).getTime(), endsAt.getTime());
  assert.equal(daysLeft(endsAt, ist('2027-01-30T00:05:00')), 5);
  assert.equal(daysLeft(endsAt, ist('2027-01-30T23:55:00')), 5);
  assert.equal(daysLeft(endsAt, ist('2027-02-03T10:00:00')), 1);
  assert.equal(daysLeft(endsAt, ist('2027-02-04T09:00:00')), 0);
  // 23:30 UTC on 30 Jan is already 31 Jan in India
  assert.equal(daysLeft(endsAt, new Date('2027-01-30T23:30:00Z')), 4);
});

test('Renew opens at midnight in India four days before the end, so the day-5 "from tomorrow" holds all day', () => {
  assert.equal(renewable(endsAt, ist('2027-01-30T23:59:00')), false);
  assert.equal(renewable(endsAt, ist('2027-01-31T00:00:00')), true);
  assert.equal(renewable(endsAt, ist('2027-02-05T10:00:00')), true);
});

test('a reminder is due once a day on the last 5 days, from 10:00 to 21:00 India time', () => {
  assert.equal(dueExpiryReminder(endsAt, ist('2027-01-29T12:00:00'), none), null); // 6 days left
  assert.deepEqual(dueExpiryReminder(endsAt, ist('2027-01-30T10:00:00'), none), {
    key: reminderKey(5, endsAt),
    daysLeft: 5,
    renewOpen: false,
  });
  assert.equal(dueExpiryReminder(endsAt, ist('2027-01-30T09:59:00'), none), null);
  assert.equal(dueExpiryReminder(endsAt, ist('2027-01-30T21:00:00'), none), null);
  assert.deepEqual(dueExpiryReminder(endsAt, ist('2027-01-31T18:00:00'), none)?.renewOpen, true);
  assert.equal(dueExpiryReminder(endsAt, ist('2027-02-03T11:00:00'), none)?.daysLeft, 1);
  assert.equal(dueExpiryReminder(endsAt, ist('2027-02-04T11:00:00'), none), null); // the last day: none
  assert.equal(dueExpiryReminder(null, ist('2027-01-30T11:00:00'), none), null);
});

test('a reminder already recorded is not due again; a renewal (new end date) starts a fresh set', () => {
  const sent = new Set([reminderKey(5, endsAt)]);
  assert.equal(dueExpiryReminder(endsAt, ist('2027-01-30T15:00:00'), sent), null);
  assert.equal(dueExpiryReminder(endsAt, ist('2027-01-31T10:00:00'), sent)?.daysLeft, 4);
  const renewed = new Date('2027-03-10T09:30:00Z');
  assert.equal(dueExpiryReminder(renewed, ist('2027-03-05T10:00:00'), sent)?.key, reminderKey(5, renewed));
});

test('WhatsApp is skipped when not set up, the box was unticked, or there is no usable number', () => {
  assert.equal(yogaWhatsappSkip({ phone: '9876543210', whatsappUpdates: true }, false), 'not_configured');
  assert.equal(yogaWhatsappSkip({ phone: '9876543210', whatsappUpdates: false }, true), 'no_updates');
  assert.equal(yogaWhatsappSkip({ phone: null, whatsappUpdates: true }, true), 'no_phone');
  assert.equal(yogaWhatsappSkip({ phone: '12', whatsappUpdates: true }, true), 'no_phone');
  assert.equal(yogaWhatsappSkip({ phone: '9876543210', whatsappUpdates: true }, true), null);
  // no box on the page (null) counts as ticked, as at checkout
  assert.equal(yogaWhatsappSkip({ phone: '+91 98765 43210', whatsappUpdates: null }, true), null);
});

test('template values: name (or "there"), course, end date in India (the course page is the button)', () => {
  assert.deepEqual(purchaseParams({ name: 'Asha', courseTitle: 'Yoga for Back Pain', endsAt }), ['Asha', 'Yoga for Back Pain', '4 February 2027']);
  const p = reminderParams({ name: null, courseTitle: 'Yoga\nfor Back Pain', endsAt });
  assert.equal(p.length, 3);
  assert.equal(p[0], 'there');
  assert.ok(!p[1]!.includes('\n'));
  assert.equal(p[2], '4 February 2027');
});

test('reminder email: "from tomorrow" five days before, renew now after', () => {
  assert.equal(whenEnds(1), 'tomorrow');
  assert.equal(whenEnds(3), 'in 3 days');
  const soon = renderYogaReminder({ courseTitle: 'Yoga for Back Pain', endsAt, daysLeft: 5, renewOpen: false, courseUrl: 'https://example.com/c' });
  assert.match(soon.subject, /ends in 5 days/);
  assert.match(soon.text, /renew it on our website from tomorrow/);
  assert.match(soon.text, /4 February 2027/);
  assert.match(soon.html, /View course/);
  const now = renderYogaReminder({ courseTitle: 'Yoga & You', endsAt, daysLeft: 1, renewOpen: true, courseUrl: 'https://example.com/c' });
  assert.match(now.subject, /ends tomorrow/);
  assert.match(now.text, /renew now/);
  assert.match(now.html, /Renew now/);
  assert.ok(now.html.includes('Yoga &amp; You'));
  assert.ok(!now.html.includes('Yoga & You'));
});
