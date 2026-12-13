/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlToText } from './html-text';

test('paragraphs and lists become plain lines', () => {
  assert.equal(htmlToText('<p>Classical oil.</p><ul><li>Joint pain</li><li>Stiffness</li></ul>'), 'Classical oil.\n\n• Joint pain\n• Stiffness');
});

test('entities decode and scripts are dropped', () => {
  assert.equal(htmlToText('Keva&rsquo;s &amp; more<script>alert(1)</script>'), 'Keva’s & more');
});

test('empty input is an empty string', () => {
  assert.equal(htmlToText(null), '');
});
