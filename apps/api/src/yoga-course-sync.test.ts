import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCourseSync, planIsEmpty, slugForAurevaId } from './lib/yoga-course-sync';
import type { AurevaCourse } from './lib/aureva';

const theirs = (over: Partial<AurevaCourse> & { courseId: string }): AurevaCourse => ({
  name: 'Name', subtitle: null, description: null, status: 'live', days: 30, pricePerMonth: 1999, ...over,
});
const ours = (over: Partial<{ id: string; slug: string; status: string; price: number | null; aurevaCourseId: string | null }>) => ({
  id: 'c1', slug: 'meru-dhanda', status: 'live', price: 199900 as number | null, aurevaCourseId: 'meru_dhanda' as string | null, ...over,
});

test('nothing to do when Keva and Aureva agree', () => {
  assert.equal(planIsEmpty(planCourseSync([ours({})], [theirs({ courseId: 'meru_dhanda' })])), true);
});

test('a known course follows Aureva between live and coming soon', () => {
  assert.deepEqual(planCourseSync([ours({ status: 'coming_soon' })], [theirs({ courseId: 'meru_dhanda' })]).setStatus, [{ id: 'c1', status: 'live' }]);
  assert.deepEqual(
    planCourseSync([ours({})], [theirs({ courseId: 'meru_dhanda', status: 'coming_soon' })]).setStatus,
    [{ id: 'c1', status: 'coming_soon' }],
  );
});

test('a hidden course is never touched, and a course without a price is never made live', () => {
  assert.equal(planIsEmpty(planCourseSync([ours({ status: 'hidden' })], [theirs({ courseId: 'meru_dhanda', status: 'coming_soon' })])), true);
  assert.equal(planIsEmpty(planCourseSync([ours({ status: 'coming_soon', price: null })], [theirs({ courseId: 'meru_dhanda' })])), true);
});

test('a course held without an Aureva id gets it by slug, status unchanged', () => {
  const plan = planCourseSync([ours({ slug: 'yoga-asthma', status: 'hidden', aurevaCourseId: null })], [theirs({ courseId: 'yoga_asthma' })]);
  assert.deepEqual(plan, { setStatus: [], setAurevaId: [{ id: 'c1', aurevaCourseId: 'yoga_asthma' }], add: [] });
});

test('a slug already tied to another Aureva id is left alone', () => {
  assert.equal(planIsEmpty(planCourseSync([ours({ slug: 'yoga-asthma', aurevaCourseId: 'other' })], [theirs({ courseId: 'yoga_asthma' })])), true);
});

test('an unknown course is added once, with price in paise', () => {
  const t = theirs({ courseId: 'new_course', name: 'New Course', subtitle: 'Sub', description: 'Text', days: 21, pricePerMonth: 2499 });
  assert.deepEqual(planCourseSync([ours({})], [theirs({ courseId: 'meru_dhanda' }), t, t]).add, [
    { slug: 'new-course', title: 'New Course', subtitle: 'Sub', description: 'Text', lengthDays: 21, price: 249900, aurevaCourseId: 'new_course' },
  ]);
  assert.equal(planCourseSync([], [theirs({ courseId: 'x', pricePerMonth: null })]).add[0]!.price, null);
});

test("a course missing from Aureva's list is left as it is", () => {
  assert.equal(planIsEmpty(planCourseSync([ours({})], [])), true);
});

test('slug is the Aureva id with hyphens', () => assert.equal(slugForAurevaId('post_knee_replacement'), 'post-knee-replacement'));
