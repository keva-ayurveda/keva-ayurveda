#!/usr/bin/env node
// Static RLS gate — no database needed, so it runs in CI.
// Every table created by a Drizzle migration (packages/db/migrations/*.sql) and not dropped by a later one must have a matching
// `alter table ... enable row level security` in packages/db/sql/*.sql. A public table without
// RLS is readable and writable by the anon key through PostgREST, so this exits 1 and names it.
//   node scripts/check-rls.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(root, 'packages/db/migrations');
const sqlDir = join(root, 'packages/db/sql');

/** SQL files in a directory, with `--` line comments and block comments removed. */
function readSql(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({
      file: f,
      text: readFileSync(join(dir, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/--[^\n]*/g, ' '),
    }));
}

/** Table name from `"public"."x"`, `public.x`, `"x"` or `x`, lower-cased; null if not public. */
function tableName(ref) {
  const parts = ref.split('.').map((p) => p.replace(/"/g, '').trim());
  if (parts.length === 2 && parts[0].toLowerCase() !== 'public') return null;
  return parts.at(-1).toLowerCase();
}

const IDENT = String.raw`(?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?`;

// Walk the migrations in order: a table a later migration drops no longer exists, so it needs no RLS.
const created = new Map(); // table -> migration file
const tableRe = new RegExp(String.raw`(create|drop)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(${IDENT})`, 'gi');
for (const { file, text } of readSql(migrationsDir)) {
  for (const m of text.matchAll(tableRe)) {
    const t = tableName(m[2]);
    if (!t) continue;
    if (m[1].toLowerCase() === 'drop') created.delete(t);
    else if (!created.has(t)) created.set(t, file);
  }
}

const enabled = new Set();
const enableRe = new RegExp(
  String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${IDENT})\s+enable\s+row\s+level\s+security`,
  'gi',
);
for (const { text } of [...readSql(sqlDir), ...readSql(migrationsDir)]) {
  for (const m of text.matchAll(enableRe)) {
    const t = tableName(m[1]);
    if (t) enabled.add(t);
  }
}

const missing = [...created.keys()].filter((t) => !enabled.has(t)).sort();

if (created.size === 0) {
  console.error('check-rls: found no CREATE TABLE in packages/db/migrations — wrong path?');
  process.exit(1);
}
if (missing.length) {
  console.error(`check-rls: ${missing.length} table(s) without row level security:`);
  for (const t of missing) console.error(`  - ${t}  (created in migrations/${created.get(t)})`);
  console.error('Add `alter table public.<name> enable row level security;` to packages/db/sql/01_rls.sql.');
  process.exit(1);
}
console.log(`check-rls: all ${created.size} migration tables have row level security enabled.`);
