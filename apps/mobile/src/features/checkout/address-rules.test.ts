/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressLine, emptyAddress, normalisePhone, phoneDigits, toAddressInput, validateAddress } from './address-rules';

test('phoneDigits keeps at most 10 digits as you type', () => {
  assert.equal(phoneDigits('98450 21234'), '9845021234');
  assert.equal(phoneDigits('9999999999999999'), '9999999999');
  assert.equal(phoneDigits('98a45#*'), '9845');
  assert.equal(phoneDigits(''), '');
});

test('phoneDigits drops a pasted +91 or 0, but never a number’s own leading 91', () => {
  assert.equal(phoneDigits('+91 98450 21234'), '9845021234');
  assert.equal(phoneDigits('+919845021234'), '9845021234');
  assert.equal(phoneDigits('098450 21234'), '9845021234');
  // A full number that starts with 91, plus one more typed digit: the extra digit is refused, the number kept.
  assert.equal(phoneDigits('91987654321'), '9198765432');
});

test('normalisePhone accepts common Indian formats', () => {
  assert.equal(normalisePhone('98450 21234'), '+919845021234');
  assert.equal(normalisePhone('+91 98450-21234'), '+919845021234');
  assert.equal(normalisePhone('09845021234'), '+919845021234');
  assert.equal(normalisePhone('12345'), null);
  assert.equal(normalisePhone('5845021234'), null);
});

test('validateAddress flags every missing field', () => {
  const e = validateAddress(emptyAddress());
  assert.deepEqual(Object.keys(e).sort(), ['city', 'line1', 'name', 'phone', 'pincode', 'state']);
});

test('PIN codes never start with 0', () => {
  const a = { ...emptyAddress('Asha', '9845021234'), line1: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '060038' };
  assert.ok(validateAddress(a).pincode);
  assert.deepEqual(validateAddress({ ...a, pincode: '560038' }), {});
});

test('toAddressInput trims and normalises', () => {
  const out = toAddressInput({ ...emptyAddress(' Asha ', '98450 21234'), line1: ' 12 MG Road ', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' });
  assert.equal(out.name, 'Asha');
  assert.equal(out.phone, '+919845021234');
  assert.equal(out.line2, null);
  assert.equal(out.country, 'IN');
});

test('addressLine skips an empty second line', () => {
  assert.equal(addressLine({ line1: '12 MG Road', line2: null, city: 'Bengaluru', state: 'Karnataka', pincode: '560038' }), '12 MG Road, Bengaluru, Karnataka 560038');
});
