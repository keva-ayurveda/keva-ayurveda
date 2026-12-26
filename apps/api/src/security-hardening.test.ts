import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { serializeError, stripQueryParams } from './lib/log-redact';
import { requireUuidParams } from './lib/uuid-params';

test('a failed query is logged without its bound values, and with the database code', () => {
  const cause = Object.assign(new Error('duplicate key value violates unique constraint "profiles_pkey"'), { code: '23505' });
  const err = new DrizzleQueryError('insert into "profiles" values ($1, $2)', ['Asha Rao', '+919876543210\nFlat 2'], cause);
  const out = JSON.stringify(serializeError(err));
  assert.doesNotMatch(out, /Asha|9876543210|Flat 2/);
  assert.match(out, /23505/);
  assert.match(out, /insert into/);
  assert.match(out, /security-hardening\.test/, 'the stack survives');
});

test('stripQueryParams leaves other text alone', () => {
  assert.equal(stripQueryParams('carrier timed out'), 'carrier timed out');
});

test('a malformed id is a 400', async () => {
  const app = Fastify();
  app.addHook('preHandler', requireUuidParams);
  app.get('/carts/:id', async () => 'ok');
  assert.equal((await app.inject('/carts/abc')).statusCode, 400);
  assert.equal((await app.inject('/carts/00000000-0000-4000-8000-000000000001')).statusCode, 200);
  await app.close();
});
