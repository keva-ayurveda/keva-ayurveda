import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';
import { dueWhere } from './jobs/yoga-aureva';

test('dueWhere: active, pending, next attempt due by the database clock', () => {
  const q = new PgDialect().sqlToQuery(dueWhere);
  assert.match(q.sql, /"status" = \$/);
  assert.match(q.sql, /"aureva_status" = \$/);
  assert.match(q.sql, /"aureva_next_attempt_at" <= now\(\)/);
  assert.deepEqual(q.params, ['active', 'pending']);
});
