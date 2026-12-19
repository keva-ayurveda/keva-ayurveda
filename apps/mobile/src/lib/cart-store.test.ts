/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartRefFrom, parseCartRef, shouldClearCart } from './cart-store';

const apiError = (status: number, error?: string) => Object.assign(new Error(error ?? `API ${status}`), { status, body: error ? { error } : undefined });

test('a new cart keeps the token from the create response', () => {
  assert.deepEqual(cartRefFrom({ id: 'c1', token: 't1' }, null), { id: 'c1', token: 't1' });
});

test('later responses without a token keep the stored token', () => {
  assert.deepEqual(cartRefFrom({ id: 'c1' }, { id: 'c1', token: 't1' }), { id: 'c1', token: 't1' });
});

test('a cart with no token anywhere is not stored', () => {
  assert.equal(cartRefFrom({ id: 'c1' }, null), null);
});

test('clears the cart when it is gone or already checked out', () => {
  assert.equal(shouldClearCart(apiError(404, 'not found')), true);
  assert.equal(shouldClearCart(apiError(409, 'cart already checked out')), true);
  assert.equal(shouldClearCart(apiError(403, 'forbidden')), true);
});

test('keeps the cart on stock problems and network errors', () => {
  assert.equal(shouldClearCart(apiError(409, 'out_of_stock')), false);
  assert.equal(shouldClearCart(new TypeError('Network request failed')), false);
  assert.equal(shouldClearCart(apiError(500)), false);
});

test('parseCartRef ignores corrupt storage', () => {
  assert.equal(parseCartRef(null), null);
  assert.equal(parseCartRef('not json'), null);
  assert.equal(parseCartRef('{"id":"c1"}'), null);
  assert.deepEqual(parseCartRef('{"id":"c1","token":"t1"}'), { id: 'c1', token: 't1' });
});
