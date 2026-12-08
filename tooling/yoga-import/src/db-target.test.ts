import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeTarget } from './db-target.js';

test('shows host and database name only', () => {
  const out = describeTarget('postgresql://postgres.abc:S3cr3t%21pw@aws-0.pooler.example.com:6543/postgres?sslmode=require');
  assert.equal(out, 'host aws-0.pooler.example.com:6543, database postgres');
});

test('never includes the user or password', () => {
  const out = describeTarget('postgresql://someuser:S3cr3tpw@db.example.com/shop');
  assert.ok(!out.includes('S3cr3tpw'));
  assert.ok(!out.includes('someuser'));
  assert.ok(!out.includes('postgresql://'));
});

test('an unparseable URL does not echo the input', () => {
  const out = describeTarget('not a url S3cr3tpw');
  assert.ok(!out.includes('S3cr3tpw'));
});
