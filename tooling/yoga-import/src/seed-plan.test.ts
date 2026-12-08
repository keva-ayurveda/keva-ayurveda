import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Catalog } from './extract.js';
import { buildSeedPlan } from './seed-plan.js';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8')) as Catalog;
const plan = buildSeedPlan(catalog);
const optionsOf = (slug: string) => plan.priceOptions.filter((p) => p.courseSlug === slug);
const lessonsOf = (slug: string) => plan.lessons.filter((l) => l.courseSlug === slug);

test('plan has every category and course from the catalogue', () => {
  assert.equal(plan.categories.length, 9);
  assert.equal(plan.courses.length, 55);
  assert.equal(plan.courses.filter((c) => c.status === 'live').length, 14);
});

test('lesson status and provider follow videoRef', () => {
  assert.equal(plan.lessons.length, catalog.courses.reduce((n, c) => n + c.lessons.length, 0));
  for (const l of plan.lessons) {
    if (l.videoRef) {
      assert.equal(l.status, 'ready');
      assert.equal(l.videoProvider, 'vimeo');
    } else {
      assert.equal(l.status, 'coming_soon');
      assert.equal(l.videoProvider, null);
    }
  }
  assert.ok(plan.lessons.some((l) => l.status === 'ready'));
});

test('1 month option on every live course and no coming-soon course', () => {
  for (const c of catalog.courses) {
    const month = optionsOf(c.slug).filter((o) => o.label === '1 month');
    if (c.status === 'live') {
      assert.equal(month.length, 1, c.slug);
      assert.equal(month[0]!.accessDays, 30);
      assert.equal(month[0]!.isActive, true);
      assert.equal(month[0]!.amount, c.pregnancy ? 249900 : 199900, c.slug);
    } else {
      assert.equal(optionsOf(c.slug).length, 0, c.slug);
    }
  }
});

test('3 months option is inactive and only on non-pregnancy live courses', () => {
  for (const c of catalog.courses) {
    const three = optionsOf(c.slug).filter((o) => o.label === '3 months');
    if (c.status === 'live' && !c.pregnancy) {
      assert.equal(three.length, 1, c.slug);
      assert.deepEqual(
        { d: three[0]!.accessDays, a: three[0]!.amount, active: three[0]!.isActive },
        { d: 90, a: 349900, active: false },
      );
    } else {
      assert.equal(three.length, 0, c.slug);
    }
  }
});

test('known courses', () => {
  assert.equal(lessonsOf('meru-dhanda').length, 60);
  assert.equal(optionsOf('meru-dhanda').find((o) => o.label === '1 month')!.amount, 199900);
  assert.equal(optionsOf('trimester-3').find((o) => o.label === '1 month')!.amount, 249900);
  assert.equal(plan.courses.find((c) => c.slug === 'incontinence')!.status, 'coming_soon');
  assert.equal(optionsOf('incontinence').length, 0);
});

test('amounts are integers and keys are unique', () => {
  for (const o of plan.priceOptions) assert.ok(Number.isInteger(o.amount) && o.amount > 0);
  const keys = plan.lessons.map((l) => `${l.courseSlug}:${l.dayNumber}`);
  assert.equal(new Set(keys).size, keys.length);
  const cats = new Set(plan.categories.map((c) => c.slug));
  for (const c of plan.courses) assert.ok(cats.has(c.categorySlug), c.slug);
});
