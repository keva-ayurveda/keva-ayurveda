/** Appointment reminder by email (appointments, Keva-owned module, see APPOINTMENTS.md; added 28 Dec 2026). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueReminders, reminderKey } from './lib/appointments';
import { reminderChannels } from './lib/appointment-notify';
import { appointmentReminderEmail } from './lib/emails/appointment-reminder';

const at = new Date('2027-01-10T06:00:00Z'); // 11:30 am in India
const dayBefore = new Date('2027-01-09T06:30:00Z'); // 23.5 hours before

test('the email reminder has its own key, so it and the WhatsApp one are each sent once', () => {
  assert.equal(reminderKey(24, at), 'reminder:24:2027-01-10T06:00:00.000Z');
  assert.equal(reminderKey(24, at, 'email'), 'reminder-email:24:2027-01-10T06:00:00.000Z');
  const whatsappSent = new Set([reminderKey(24, at)]);
  assert.deepEqual(dueReminders(at, dayBefore, [24], whatsappSent), []);
  assert.deepEqual(dueReminders(at, dayBefore, [24], whatsappSent, 'email'), [
    { hours: 24, key: 'reminder-email:24:2027-01-10T06:00:00.000Z' },
  ]);
  const both = new Set([reminderKey(24, at), reminderKey(24, at, 'email')]);
  assert.deepEqual(dueReminders(at, dayBefore, [24], both, 'email'), []);
});

test('reminders go on each channel that is set up', () => {
  assert.deepEqual(reminderChannels({ whatsapp: true, email: true }), ['whatsapp', 'email']);
  assert.deepEqual(reminderChannels({ whatsapp: false, email: true }), ['email']);
  assert.deepEqual(reminderChannels({ whatsapp: true, email: false }), ['whatsapp']);
  assert.deepEqual(reminderChannels({ whatsapp: false, email: false }), []);
});

test('the reminder email carries the place and the time, escaped, and nothing else', () => {
  const m = appointmentReminderEmail({ name: 'Asha', location: 'Keva <Indiranagar>', when: 'Sun 10 Jan, 11:30 am' });
  assert.equal(m.subject, 'Reminder: your consultation on Sun 10 Jan, 11:30 am');
  assert.match(m.text, /^Hello Asha,/);
  assert.match(m.text, /your consultation at Keva <Indiranagar> is on Sun 10 Jan, 11:30 am\./);
  assert.ok(m.html.includes('Keva &lt;Indiranagar&gt;'));
  assert.ok(!m.html.includes('<Indiranagar>'));
  assert.match(appointmentReminderEmail({ name: null, location: 'Keva', when: 'x' }).text, /^Hello there,/);
});
