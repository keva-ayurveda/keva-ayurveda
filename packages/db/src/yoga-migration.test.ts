import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getTableColumns } from 'drizzle-orm';
import { yogaCourses } from './schema-yoga';

const catalog = JSON.parse(
  readFileSync(new URL('../../../tooling/yoga-import/data/catalog.json', import.meta.url), 'utf8'),
) as { courses: { slug: string; pregnancy: boolean }[] };

const sql = readFileSync(new URL('../migrations/0013_yoga_aureva.sql', import.meta.url), 'utf8');

const LIVE = [
  'meru-dhanda', 'yathaparu', 'moola-bandha', 'trimester-2', 'trimester-3', 'post-natal', 'incontinence',
  'agnyaashayam', 'svasthya', 'insomnia', 'pranayama-short', 'detox-yoga', 'fibromyalgia', 'shvaasa',
  'general-health', 'varicose-veins', 'pain-in-feet',
];

test('price is copied from the price options before that table is dropped', () => {
  const update = sql.indexOf('UPDATE yoga_courses c SET price');
  const drop = sql.indexOf('DROP TABLE "yoga_price_options"');
  assert.ok(update >= 0, 'price UPDATE missing');
  assert.ok(drop >= 0, 'DROP TABLE yoga_price_options missing');
  assert.ok(update < drop);
});

test('all 17 live slugs are listed', () => {
  assert.equal(LIVE.length, 17);
  for (const slug of LIVE) assert.ok(sql.includes(`'${slug}'`), slug);
});

test('the removed tables are dropped and the settings row is deleted last', () => {
  for (const t of ['yoga_lessons', 'yoga_lesson_progress', 'yoga_challenge_runs', 'yoga_challenge_checkins', 'yoga_price_options']) {
    assert.ok(sql.includes(`DROP TABLE "${t}"`), t);
  }
  assert.ok(sql.trimEnd().endsWith("DELETE FROM settings WHERE key = 'yoga';"));
});

const SOON = [
  'arthritis-care', 'trimester-1', 'pcos-yoga', 'pmos-yoga', 'menstrual-health', 'infertility-yoga',
  'pregnancy-back-pain', 'pregnancy-pelvic-pain', 'pregnancy-gdm', 'pregnancy-placenta-previa',
  'pregnancy-preeclampsia', 'pregnancy-breech', 'menopause-yoga', 'destress-yoga', 'htn-yoga', 'ibs-yoga',
  'digestive-health', 'diabetes-yoga', 'cholesterol-yoga', 'parkinsons-yoga', 'paralysis-yoga', 'sciatica-yoga',
  'yoddha-gym', 'yoddha-cricket', 'yoddha-running', 'yoddha-badminton', 'post-hysterectomy', 'post-mastectomy',
  'post-knee-replacement', 'post-hip-replacement', 'post-acl-repair', 'post-hernia', 'post-bmt',
  'post-cholecystectomy', 'post-whipples', 'seniors-yoga', 'chair-yoga',
];

const statements = sql.split('--> statement-breakpoint').map((x) => x.trim());

test('all 37 coming-soon slugs are listed', () => {
  assert.equal(SOON.length, 37);
  for (const slug of SOON) assert.ok(sql.includes(`'${slug}'`), slug);
});

test('payments constraint is dropped before its column', () => {
  const c = sql.indexOf('DROP CONSTRAINT "yoga_payments_price_option_id_yoga_price_options_id_fk"');
  const col = sql.indexOf('DROP COLUMN "price_option_id"');
  assert.ok(c >= 0 && col >= 0 && c < col);
});

test('both status updates leave hidden courses alone', () => {
  const ups = statements.filter((x) => /UPDATE yoga_courses SET status = '(live|coming_soon)'/.test(x));
  assert.equal(ups.length, 2);
  for (const u of ups) assert.ok(u.includes("status <> 'hidden'"));
});

test('price backfill covers every unpriced course, between the price copy and the drops', () => {
  const copy = sql.indexOf('UPDATE yoga_courses c SET price');
  const preg = sql.indexOf('UPDATE yoga_courses SET price = 249900 WHERE price IS NULL');
  const rest = sql.indexOf("UPDATE yoga_courses SET price = 199900 WHERE price IS NULL AND slug <> 'yoga-asthma'");
  const drop = sql.indexOf('DROP TABLE "yoga_price_options"');
  assert.ok(copy >= 0 && preg > copy && rest > preg && drop > rest);
  const m = /SET price = 249900 WHERE price IS NULL AND slug IN \(([^)]*)\)/.exec(sql);
  assert.ok(m);
  const inSql = new Set([...m![1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]));
  const expected = new Set(catalog.courses.filter((c) => c.pregnancy).map((c) => c.slug));
  assert.ok(expected.size > 0);
  assert.deepEqual([...inSql].sort(), [...expected].sort());
});

test('no chunk between breakpoints is empty or only a comment', () => {
  for (const st of statements) {
    const code = st.split('\n').filter((l) => l.trim() && !l.trim().startsWith('--')).join('');
    assert.ok(code.length > 0, `comment-only chunk: ${st.slice(0, 60)}`);
  }
});

// ---- 05_yoga.sql: what PostgREST (anon, authenticated) may read of yoga_courses ----

const rls = readFileSync(new URL('../sql/05_yoga.sql', import.meta.url), 'utf8').toLowerCase();
const rlsStatements = rls
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map((x) => x.replace(/\s+/g, ' ').trim());

test('05_yoga.sql: aureva_course_id is in no grant to anon or authenticated', () => {
  const grants = rlsStatements.filter((x) => /\bgrant\b/.test(x) && !/\brevoke\b/.test(x));
  for (const g of grants) assert.ok(!g.includes('aureva_course_id'), g);
  // The table-wide SELECT Supabase gives every role is taken away, then a column list is granted back.
  assert.ok(rlsStatements.some((x) => x.includes('revoke select on public.yoga_courses from anon, authenticated')));
  const courseGrant = grants.find((x) => /grant select \(.*\) on public\.yoga_courses to anon, authenticated/.test(x));
  assert.ok(courseGrant, 'column grant on yoga_courses missing');
  const cols = /grant select \(([^)]*)\)/.exec(courseGrant!)![1]!.split(',').map((c) => c.trim());
  const expected = Object.values(getTableColumns(yogaCourses))
    .map((c) => c.name)
    .filter((n) => n !== 'aureva_course_id');
  assert.deepEqual([...cols].sort(), [...expected].sort());
});
