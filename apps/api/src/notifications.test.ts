import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_WHATSAPP_ORDER_EVENTS,
  OPT_IN_KEYWORDS,
  OPT_OUT_KEYWORDS,
  ORDER_NOTIFICATIONS,
  TEMPLATES,
  buildParams,
  clean,
  parseWhatsAppOrderEvents,
  skippedDedupeKey,
  skippedKeyPrefix,
  type OrderNotification,
} from './lib/notifications';

// Pure: no database. buildParams only reads the DB for the shipped event's tracking number, and
// without a database that lookup returns null ("being assigned").
type OrderArg = Parameters<typeof buildParams>[1];
type ItemsArg = Parameters<typeof buildParams>[2];

const order = {
  id: '00000000-0000-0000-0000-000000000001',
  orderNumber: 'ORD-10042',
  paymentMethod: 'razorpay',
  totalAmount: 129_900,
  placedAt: new Date('2026-12-01T10:00:00Z'),
  createdAt: new Date('2026-12-01T10:00:00Z'),
} as unknown as OrderArg;
const items = [{ quantity: 2 }, { quantity: 1 }] as unknown as ItemsArg;

/** Variables the engine sends per event: count, and whether the template has a {{1}} URL button. */
const EXPECTED: Record<OrderNotification, { params: number; urlButton: boolean }> = {
  order_confirmed: { params: 5, urlButton: true },
  order_shipped: { params: 4, urlButton: true },
  out_for_delivery: { params: 2, urlButton: true },
  order_delivered: { params: 2, urlButton: true },
  order_cancelled: { params: 3, urlButton: false },
  refund_initiated: { params: 4, urlButton: false },
  cod_confirm: { params: 3, urlButton: false },
};

test('each event sends the documented number of variables, and a URL-button value only where expected', async () => {
  for (const event of ORDER_NOTIFICATIONS) {
    const built = await buildParams(event, order, items, 'Asha Rao');
    assert.ok(built, event);
    assert.equal(built.bodyParams.length, EXPECTED[event].params, `${event} param count`);
    assert.equal(built.buttonUrlParam !== undefined, EXPECTED[event].urlButton, `${event} URL button`);
    if (built.buttonUrlParam !== undefined) assert.equal(built.buttonUrlParam, 'ORD-10042');
  }
});

test('variables are in the order the templates expect', async () => {
  const confirmed = await buildParams('order_confirmed', order, items, 'Asha Rao');
  assert.deepEqual(confirmed?.bodyParams.slice(0, 4), ['Asha', 'purchase', 'ORD-10042', '3 items']);
  assert.match(confirmed!.bodyParams[4]!, /Dec 2026/);

  const cod = { ...order, paymentMethod: 'cod' } as OrderArg;
  assert.equal((await buildParams('order_confirmed', cod, items, 'Asha'))?.bodyParams[1], 'Cash on Delivery order');

  assert.deepEqual((await buildParams('order_shipped', order, items, 'Asha'))?.bodyParams, [
    'Asha',
    'ORD-10042',
    'warehouse',
    'being assigned',
  ]);
  assert.deepEqual((await buildParams('out_for_delivery', order, items, 'Asha'))?.bodyParams, ['ORD-10042', 'today']);
  assert.deepEqual((await buildParams('order_delivered', order, items, 'Asha'))?.bodyParams, ['Asha', 'ORD-10042']);
  assert.deepEqual((await buildParams('order_cancelled', order, items, 'Asha'))?.bodyParams, ['Asha', 'ORD-10042', '5-7']);
  assert.deepEqual((await buildParams('refund_initiated', order, items, 'Asha', 50_000))?.bodyParams, [
    'Asha',
    '₹500',
    'ORD-10042',
    '5-7',
  ]);
  assert.deepEqual((await buildParams('refund_initiated', order, items, 'Asha'))?.bodyParams[1], '₹1,299');
  assert.deepEqual((await buildParams('cod_confirm', order, items, 'Asha'))?.bodyParams, ['Asha', 'ORD-10042', '₹1,299']);
});

test('a missing or one-letter name falls back to "there"', async () => {
  assert.equal((await buildParams('order_delivered', order, items, null))?.bodyParams[0], 'there');
  assert.equal((await buildParams('order_delivered', order, items, 'A'))?.bodyParams[0], 'there');
});

test('clean() caps a variable at 30 characters and keeps it on one line', () => {
  assert.equal(clean('short'), 'short');
  const long = clean('Ashwagandha Root Extract Capsules 60 count');
  assert.equal(long.length, 30);
  assert.ok(long.endsWith('…'));
  assert.equal(clean('line one\nline\ttwo     end'), 'line one line two end');
  assert.equal(clean('x'.repeat(30)), 'x'.repeat(30));
});

test('no variable ever exceeds 30 characters, even with long names and order numbers', async () => {
  const longOrder = { ...order, orderNumber: 'ORDER-2026-12-01-000000000000042' } as OrderArg;
  for (const event of ORDER_NOTIFICATIONS) {
    const built = await buildParams(event, longOrder, items, 'Bartholomewwwwwwwwwwwwwwwwwwwwwwwwwwww Smith');
    for (const p of built!.bodyParams) assert.ok(p.length <= 30, `${event}: "${p}"`);
  }
});

test('the example template file matches what the engine sends', async () => {
  const file = fileURLToPath(new URL('../../../docs/whatsapp-templates.example.json', import.meta.url));
  const doc = JSON.parse(readFileSync(file, 'utf8')) as {
    templates: {
      name: string;
      body?: string;
      bodyExamples?: string[];
      buttons?: { type: string; text: string; url?: string }[];
    }[];
  };
  for (const event of ORDER_NOTIFICATIONS) {
    const entry = doc.templates.find((t) => t.name === TEMPLATES[event].name);
    assert.ok(entry, `${TEMPLATES[event].name} missing from the example`);
    const vars = new Set([...(entry.body ?? '').matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1]));
    assert.equal(vars.size, EXPECTED[event].params, `${entry.name} variables`);
    // Order, not just count: each sample value sits in the {{n}} slot where the engine puts it.
    const built = await buildParams(event, order, items, 'Asha');
    for (const sample of ['Asha', 'ORD-10042', '5-7', '₹1,299']) {
      assert.equal(
        (entry.bodyExamples ?? []).indexOf(sample),
        built!.bodyParams.indexOf(sample),
        `${entry.name}: position of "${sample}"`,
      );
    }
    const first = entry.buttons?.[0];
    const urlFirst = first?.type === 'url' && /\{\{1\}\}$/.test(first.url ?? '');
    assert.equal(urlFirst, EXPECTED[event].urlButton, `${entry.name} URL button at index 0`);
  }
  // The webhook recognises COD taps by these exact texts.
  const cod = doc.templates.find((t) => t.name === 'cod_confirm');
  const replies = (cod?.buttons ?? []).filter((b) => b.type === 'quick_reply').map((b) => b.text.toLowerCase());
  assert.ok(replies.includes('confirm order') && replies.includes('cancel order'));
});

test('event list: all seven by default, de-duplicated, malformed falls back to all', () => {
  assert.deepEqual(DEFAULT_WHATSAPP_ORDER_EVENTS, [...ORDER_NOTIFICATIONS]);
  assert.equal(DEFAULT_WHATSAPP_ORDER_EVENTS.length, 7);
  assert.deepEqual(parseWhatsAppOrderEvents(undefined), [...ORDER_NOTIFICATIONS]);
  assert.deepEqual(parseWhatsAppOrderEvents({ events: [] }), [...ORDER_NOTIFICATIONS]);
  assert.deepEqual(parseWhatsAppOrderEvents(['bogus']), [...ORDER_NOTIFICATIONS]);
  // An empty list is a real choice: every update off.
  assert.deepEqual(parseWhatsAppOrderEvents([]), []);
  assert.deepEqual(parseWhatsAppOrderEvents(['order_shipped', 'order_confirmed', 'order_shipped']), [
    'order_confirmed',
    'order_shipped',
  ]);
  const filtered = parseWhatsAppOrderEvents(['order_confirmed', 'order_delivered']);
  assert.equal(filtered.includes('order_shipped'), false);
  assert.equal(filtered.includes('order_delivered'), true);
});

test('opt-out and opt-in keywords are lower-case and never overlap', () => {
  for (const k of [...OPT_OUT_KEYWORDS, ...OPT_IN_KEYWORDS]) assert.equal(k, k.trim().toLowerCase());
  assert.ok(OPT_OUT_KEYWORDS.includes('stop'));
  assert.ok(OPT_IN_KEYWORDS.includes('start'));
  assert.deepEqual(OPT_IN_KEYWORDS, ['start', 'unstop', 'subscribe']);
  assert.equal(OPT_OUT_KEYWORDS.filter((k) => OPT_IN_KEYWORDS.includes(k)).length, 0);
});

test('a skip row never takes the real dedupe key, so a later send still goes out', () => {
  const base = '00000000-0000-0000-0000-000000000001:order_shipped';
  const key = skippedDedupeKey(base, new Date('2026-12-06T12:00:00Z'));
  assert.notEqual(key, base);
  assert.ok(key.startsWith(skippedKeyPrefix(base)));
  assert.equal(key, `${base}:skipped:2026-12-06T12:00:00.000Z`);
});
