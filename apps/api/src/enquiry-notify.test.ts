import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ENQUIRY_TEMPLATE, enquiryNoticeParams, enquiryNoticeSkip } from './lib/enquiry-notify';

const to = { name: 'Asha', phone: '+919876543210' };

test('enquiry notice: goes out only when WhatsApp is set up, updates are not refused and the number is usable', () => {
  assert.equal(enquiryNoticeSkip(to, true), null);
  assert.equal(enquiryNoticeSkip({ ...to, whatsappUpdates: true }, true), null);
  assert.equal(enquiryNoticeSkip(to, false), 'not_configured');
  assert.equal(enquiryNoticeSkip({ ...to, whatsappUpdates: false }, true), 'no_updates');
  assert.equal(enquiryNoticeSkip({ ...to, phone: '12345' }, true), 'no_phone');
  assert.equal(enquiryNoticeSkip({ ...to, phone: '+971501234567' }, true), null);
});

test('enquiry notice: one variable, the name on one line; never empty', () => {
  assert.deepEqual(enquiryNoticeParams({ name: ' Asha\nRao ' }), ['Asha Rao']);
  assert.deepEqual(enquiryNoticeParams({ name: '  ' }), ['there']);
});

test('enquiry notice: the template it names is in the brand list, with one variable', () => {
  const file = JSON.parse(readFileSync(new URL('../../../brand/whatsapp/templates.json', import.meta.url), 'utf8')) as {
    defaultLanguage: string;
    templates: { name: string; body?: string; bodyExamples?: string[] }[];
  };
  const t = file.templates.find((x) => x.name === ENQUIRY_TEMPLATE.name);
  assert.ok(t, 'enquiry_received is in brand/whatsapp/templates.json');
  assert.equal(file.defaultLanguage, ENQUIRY_TEMPLATE.language);
  assert.deepEqual(t.body?.match(/\{\{\d+\}\}/g), ['{{1}}']);
  assert.equal(t.bodyExamples?.length, 1);
});
