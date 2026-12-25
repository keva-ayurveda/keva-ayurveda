// appointments (Keva-owned module, see APPOINTMENTS.md): the staff alert email for new requests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLink, parseRecipients, staffAlertEmail, type StaffAlertRow } from './lib/staff-alert';

test('parseRecipients: comma or space separated, trimmed, lower-cased, deduplicated, invalid dropped', () => {
  assert.deepEqual(parseRecipients(' Help@Example.com, info@example.com ,, drk@gmail.com help@example.com; nope '), [
    'help@example.com',
    'info@example.com',
    'drk@gmail.com',
  ]);
  assert.deepEqual(parseRecipients(''), []);
  assert.deepEqual(parseRecipients(undefined), []);
  assert.equal(parseRecipients(Array.from({ length: 20 }, (_, i) => `s${i}@x.com`).join(',')).length, 10);
});

test('adminLink: bookings open Appointments, enquiries and call-backs open Enquiries; no link without a base', () => {
  assert.equal(adminLink('https://admin.example.com/', { id: 'a1', kind: 'appointment' }), 'https://admin.example.com/appointments?id=a1');
  assert.equal(adminLink('https://admin.example.com', { id: 'e1', kind: 'enquiry' }), 'https://admin.example.com/appointments/enquiries?id=e1');
  assert.equal(adminLink('https://admin.example.com', { id: 'c1', kind: 'callback' }), 'https://admin.example.com/appointments/enquiries?id=c1');
  assert.equal(adminLink('', { id: 'a1', kind: 'appointment' }), null);
});

const base: StaffAlertRow = {
  id: 'abc',
  kind: 'appointment',
  source: 'website',
  name: 'Asha <b>R</b>',
  phone: '+919876543210',
  email: 'asha@example.com',
  location: 'Bangalore - JP Nagar',
  preferredDate: '2026-12-28',
  answers: { _consultation: { payment: 'unpaid', sent: [] }, concern: { id: '__typed', title: 'severe back pain' } },
  createdAt: new Date('2026-12-25T09:35:00Z'),
};

test('staffAlertEmail: who, how to reach them, branch, date and payment; escaped; never the concern', () => {
  const m = staffAlertEmail({ ...base, topic: 'severe back pain' } as StaffAlertRow, 'https://admin.example.com');
  assert.equal(m.subject, 'New consultation booking: Asha <b>R</b> · Bangalore - JP Nagar');
  for (const want of ['+919876543210', 'asha@example.com', 'Bangalore - JP Nagar', '28 Dec 2026', 'Pay at the centre', 'Website form', '25 Dec 2026']) {
    assert.ok(m.text.includes(want), want);
    assert.ok(m.html.includes(want), want);
  }
  assert.ok(m.html.includes('Asha &lt;b&gt;R&lt;/b&gt;'));
  assert.ok(!m.html.includes('<b>R</b>'));
  assert.ok(!m.text.includes('back pain') && !m.html.includes('back pain'));
  assert.ok(m.text.includes('https://admin.example.com/appointments?id=abc'));
});

test('staffAlertEmail: an enquiry from WhatsApp with no branch, date or payment leaves those lines out', () => {
  const m = staffAlertEmail(
    { ...base, kind: 'enquiry', source: 'whatsapp', location: null, preferredDate: null, email: null, answers: {} },
    '',
  );
  assert.equal(m.subject, 'New enquiry: Asha <b>R</b>');
  assert.ok(m.text.includes('Received through: WhatsApp'));
  assert.ok(m.text.includes('Email: —'));
  assert.ok(!m.text.includes('Branch') && !m.text.includes('Preferred date') && !m.text.includes('Payment'));
  assert.ok(!m.text.includes('Open in the admin'));
});
