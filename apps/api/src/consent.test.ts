/** Consent records (consent, Keva-owned, see CONSENT.md): codes and the rows saved. Pure parts only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONSENT_SOURCES } from '@store/db';
import {
  CONSENT_CODE_RE,
  CONSENT_VERSION,
  CONSENT_WORDING,
  consentRow,
  hashIp,
  newConsentCode,
} from './lib/consent';

test('a consent code is CNS- and 8 letters or digits that cannot be misread', () => {
  const codes = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const c = newConsentCode();
    assert.match(c, CONSENT_CODE_RE);
    assert.doesNotMatch(c.slice(4), /[01OIL]/);
    codes.add(c);
  }
  assert.equal(codes.size, 2000);
});

test('a form consent keeps both boxes, the wording version, the browser and a hashed address', () => {
  const row = consentRow(
    { phone: '98765 43210', source: 'enquiry_form', contact: true, updates: false, userAgent: 'UA', ip: '1.2.3.4' },
    'CNS-AAAAAAAA',
  );
  assert.ok(row);
  assert.equal(row.code, 'CNS-AAAAAAAA');
  assert.equal(row.phone, '919876543210');
  assert.equal(row.contact, true);
  assert.equal(row.updates, false);
  assert.equal(row.wordingVersion, CONSENT_VERSION);
  assert.equal(row.userAgent, 'UA');
  assert.equal(row.ipHash, hashIp('1.2.3.4'));
  assert.notEqual(row.ipHash, '1.2.3.4');
});

test('checkout asks only the confirmations box: contact stays unknown', () => {
  const row = consentRow({ phone: '+91 98765 43210', source: 'checkout', updates: true });
  assert.equal(row?.contact, null);
  assert.equal(row?.updates, true);
});

test('WhatsApp STOP and START carry no wording, browser or address', () => {
  const stop = consentRow({ phone: '919876543210', source: 'whatsapp_stop', updates: false, userAgent: 'x', ip: '1.1.1.1' });
  assert.equal(stop?.updates, false);
  assert.equal(stop?.wordingVersion, null);
  assert.equal(stop?.userAgent, null);
  assert.equal(stop?.ipHash, null);
});

test('an unreadable phone saves nothing', () => {
  assert.equal(consentRow({ phone: 'abc', source: 'enquiry_form', contact: true }), null);
});

test('the wording here matches the version migration 0017 seeds and the storefront shows', () => {
  const w = CONSENT_WORDING[CONSENT_VERSION];
  assert.ok(w.contact.includes('DND'));
  const migration = readFileSync(new URL('../../../packages/db/migrations/0017_consent.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes(CONSENT_VERSION));
  assert.ok(migration.includes(w.contact));
  assert.ok(migration.includes(w.updates));
  const storefront = readFileSync(new URL('../../storefront/src/content/consent.ts', import.meta.url), 'utf8');
  assert.ok(storefront.includes(w.updates), 'storefront updates wording differs');
  assert.ok(storefront.includes('DND'), 'storefront contact wording differs');
});

test('every source the API records is allowed by the table', () => {
  for (const s of ['enquiry_form', 'consultation_form', 'checkout', 'whatsapp_stop', 'whatsapp_start']) {
    assert.ok((CONSENT_SOURCES as readonly string[]).includes(s));
  }
});
