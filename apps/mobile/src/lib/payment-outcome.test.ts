/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapRazorpayError, mapRazorpaySuccess } from './payment-outcome';

test('success carries ids and signature', () => {
  assert.deepEqual(mapRazorpaySuccess({ razorpay_payment_id: 'pay_1', razorpay_order_id: 'order_1', razorpay_signature: 'sig' }, 'order_x'), {
    status: 'paid',
    paymentId: 'pay_1',
    orderId: 'order_1',
    signature: 'sig',
  });
});

test('success without an order id falls back to ours', () => {
  const r = mapRazorpaySuccess({ razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' }, 'order_x');
  assert.equal(r.status === 'paid' && r.orderId, 'order_x');
});

test('cancel codes differ per platform', () => {
  assert.deepEqual(mapRazorpayError({ code: 2, description: 'x' }, 'ios'), { status: 'dismissed' });
  assert.deepEqual(mapRazorpayError({ code: 0, description: 'x' }, 'android'), { status: 'dismissed' });
  assert.equal(mapRazorpayError({ code: 2, description: 'Network error' }, 'android').status, 'failed');
});

test('a cancel described in words is dismissed', () => {
  assert.deepEqual(mapRazorpayError({ code: 5, description: 'Payment cancelled by user' }, 'ios'), { status: 'dismissed' });
});

test('nested JSON descriptions are unwrapped', () => {
  const r = mapRazorpayError({ code: 1, description: JSON.stringify({ error: { description: 'Card declined.' } }) }, 'ios');
  assert.equal(r.status, 'failed');
  assert.match(r.status === 'failed' ? r.message : '', /Card declined\./);
});
