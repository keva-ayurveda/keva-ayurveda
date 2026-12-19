import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildSeedPlan, categoryForceSet, courseForceSet, type SeedCatalog } from './seed-plan.js';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8')) as SeedCatalog;
const plan = buildSeedPlan(catalog);
const course = (slug: string) => plan.courses.find((c) => c.slug === slug)!;

test('plan has every category and course from the catalogue', () => {
  assert.equal(plan.categories.length, 9);
  assert.equal(plan.courses.length, 55);
  assert.equal(plan.courses.filter((c) => c.status === 'live').length, 17);
  assert.equal(plan.courses.filter((c) => c.status === 'coming_soon').length, 37);
  assert.equal(plan.courses.filter((c) => c.status === 'hidden').length, 1);
});

test('plan has no lessons or price options', () => {
  assert.deepEqual(Object.keys(plan).sort(), ['categories', 'courses']);
  for (const c of plan.courses) {
    assert.ok(!('lessons' in c), c.slug);
    assert.ok(!('priceOptions' in c), c.slug);
  }
});

test('every non-hidden course carries its Aureva ID (slug with underscores)', () => {
  for (const c of plan.courses.filter((x) => x.status !== 'hidden')) {
    assert.equal(c.aurevaCourseId, c.slug.replaceAll('-', '_'), c.slug);
  }
});

test('yoga-asthma is hidden and has no Aureva ID', () => {
  assert.equal(course('yoga-asthma').status, 'hidden');
  assert.equal(course('yoga-asthma').aurevaCourseId, null);
});

test('prices are integer paise: 249900 for pregnancy courses, 199900 for the rest', () => {
  for (const c of catalog.courses) {
    const planned = course(c.slug);
    assert.ok(Number.isInteger(planned.price), c.slug);
    assert.equal(planned.price, c.pregnancy ? 249900 : 199900, c.slug);
  }
  assert.equal(course('trimester-3').price, 249900);
  assert.equal(course('meru-dhanda').price, 199900);
});

test('known statuses from the Aureva list', () => {
  for (const s of ['post-natal', 'incontinence', 'pranayama-short', 'fibromyalgia', 'varicose-veins', 'pain-in-feet']) {
    assert.equal(course(s).status, 'live', s);
  }
  for (const s of ['infertility-yoga', 'pregnancy-pelvic-pain']) assert.equal(course(s).status, 'coming_soon', s);
});

test('keys are unique and categories exist', () => {
  assert.equal(new Set(catalog.courses.map((c) => c.slug)).size, catalog.courses.length);
  assert.equal(new Set(catalog.categories.map((c) => c.slug)).size, catalog.categories.length);
  const cats = new Set(plan.categories.map((c) => c.slug));
  for (const c of plan.courses) assert.ok(cats.has(c.categorySlug), c.slug);
});

test('force: categories refresh name and position only', () => {
  assert.deepEqual(Object.keys(categoryForceSet(plan.categories[0]!)).sort(), ['name', 'position']);
});

test('force never changes status or price on an existing row', () => {
  const set = courseForceSet(plan.courses[0]!, 'cat-id');
  assert.ok(!('status' in set));
  assert.ok(!('price' in set));
  assert.deepEqual(Object.keys(set).sort(), [
    'categoryId',
    'description',
    'lengthDays',
    'position',
    'subtitle',
    'title',
  ]);
});
