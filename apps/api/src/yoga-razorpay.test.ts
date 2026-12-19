import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchOrderPayments } from './lib/yoga-razorpay';

const creds = { keyId: 'k', keySecret: 's' };

test('fetchOrderPayments maps items to id, status, amount, currency and calls the order URL with basic auth', async () => {
  let url = '';
  let auth = '';
  const fake = (async (u: string, init: RequestInit) => {
    url = u;
    auth = (init.headers as Record<string, string>).authorization!;
    return new Response(JSON.stringify({ items: [{ id: 'pay_1', status: 'captured', amount: 199900, currency: 'INR', email: 'x@y.z' }] }));
  }) as unknown as typeof fetch;
  const out = await fetchOrderPayments('order_1', { ...creds, fetch: fake });
  assert.deepEqual(out, [{ id: 'pay_1', status: 'captured', amount: 199900, currency: 'INR' }]);
  assert.equal(url, 'https://api.razorpay.com/v1/orders/order_1/payments');
  assert.equal(auth, 'Basic ' + Buffer.from('k:s').toString('base64'));
});

test('fetchOrderPayments: a missing items list is empty; a non-2xx throws', async () => {
  const ok = (async () => new Response('{}')) as unknown as typeof fetch;
  assert.deepEqual(await fetchOrderPayments('o', { ...creds, fetch: ok }), []);
  const bad = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(fetchOrderPayments('o', { ...creds, fetch: bad }), /razorpay_order_payments_failed: 500/);
});
