import assert from 'node:assert/strict';
import { test } from 'node:test';
import branchData from '../../../brand/branches.json';
import { brand } from './brand';

test('brand.clinics: the bookable branches of brand/branches.json, under the website\'s names', () => {
  const bookable = branchData.branches.filter((b) => b.booking).map((b) => b.label);
  assert.deepEqual([...brand.clinics], bookable);
  for (const wanted of ['BTM Layout - Bangalore', 'Hesaraghatta - Bangalore', 'Nagpur - Maharashtra', 'Mysore - Karnataka']) assert.ok(brand.clinics.includes(wanted), wanted);
  assert.ok(!brand.clinics.includes('Jayanagar'));
});
