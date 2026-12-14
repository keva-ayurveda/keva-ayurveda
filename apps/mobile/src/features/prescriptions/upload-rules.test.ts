/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPrescriptionType, prescriptionStatusLabel, resizeTarget, uploadErrorMessage } from './upload-rules';

test('resizeTarget leaves small photos alone', () => {
  assert.equal(resizeTarget(1600, 1200), null);
  assert.equal(resizeTarget(2000, 1000), null);
  assert.equal(resizeTarget(0, 0), null);
});

test('resizeTarget shrinks the long edge to 2000', () => {
  assert.deepEqual(resizeTarget(4032, 3024), { width: 2000 });
  assert.deepEqual(resizeTarget(3024, 4032), { height: 2000 });
});

test('only the API’s file types pass', () => {
  assert.equal(isPrescriptionType('image/jpeg'), true);
  assert.equal(isPrescriptionType('application/pdf'), true);
  assert.equal(isPrescriptionType('image/heic'), false);
  assert.equal(isPrescriptionType(null), false);
});

test('upload errors map to readable copy', () => {
  assert.match(uploadErrorMessage('file_too_large'), /10 MB/);
  assert.match(uploadErrorMessage('prescriptions_disabled'), /switched off/);
  assert.match(uploadErrorMessage('something_new'), /try again/);
});

test('status labels', () => {
  assert.deepEqual(prescriptionStatusLabel('approved', true), { label: 'Approved', tone: 'success' });
  assert.deepEqual(prescriptionStatusLabel('approved', false), { label: 'Expired', tone: 'neutral' });
  assert.equal(prescriptionStatusLabel('pending', true).tone, 'warning');
});
