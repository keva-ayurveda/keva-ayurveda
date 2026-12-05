import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseOtpChannel, SMS_PREFERENCE_TTL_MS, type ChannelInput } from './lib/otp-channel';

const now = new Date('2026-12-06T12:00:00Z');
const base: ChannelInput = { flagOn: true, waConfigured: true, waAllowed: true, smsAvailable: true, now };
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

test('WhatsApp first, SMS as fallback, when both are available', () => {
  assert.deepEqual(chooseOtpChannel(base), { primary: 'whatsapp', fallback: 'sms' });
});

test('flag off, WhatsApp not configured or number not allowlisted: SMS only', () => {
  for (const off of [{ flagOn: false }, { waConfigured: false }, { waAllowed: false }]) {
    assert.deepEqual(chooseOtpChannel({ ...base, ...off }), { primary: 'sms', fallback: null });
  }
});

test('MFA codes never go on WhatsApp', () => {
  assert.deepEqual(chooseOtpChannel({ ...base, smsType: 'mfa' }), { primary: 'sms', fallback: null });
});

test('a recent SMS preference puts SMS first; WhatsApp stays as fallback', () => {
  assert.deepEqual(chooseOtpChannel({ ...base, preferred: 'sms', preferredAt: daysAgo(2) }), {
    primary: 'sms',
    fallback: 'whatsapp',
  });
});

test('an SMS preference lapses after 30 days', () => {
  const at = new Date(now.getTime() - SMS_PREFERENCE_TTL_MS - 1);
  assert.deepEqual(chooseOtpChannel({ ...base, preferred: 'sms', preferredAt: at }), {
    primary: 'whatsapp',
    fallback: 'sms',
  });
});

test('without SMS an SMS preference cannot lock the customer out', () => {
  assert.deepEqual(chooseOtpChannel({ ...base, smsAvailable: false, preferred: 'sms', preferredAt: daysAgo(1) }), {
    primary: 'whatsapp',
    fallback: null,
  });
});

test('no channel at all', () => {
  assert.deepEqual(chooseOtpChannel({ ...base, flagOn: false, smsAvailable: false }), { primary: null, fallback: null });
});
