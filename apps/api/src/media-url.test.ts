import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foreignMediaUrls, isOwnMediaUrl } from './lib/media-url';

const BASES = ['https://abc.supabase.co/storage/v1/object/public/product-media/', 'https://cdn.example.com/'];

test('own storage and CDN URLs are accepted', () => {
  assert.equal(isOwnMediaUrl('https://abc.supabase.co/storage/v1/object/public/product-media/products/x.webp', BASES), true);
  assert.equal(isOwnMediaUrl('https://cdn.example.com/products/x.webp', BASES), true);
});

test('other hosts, other buckets, traversal and credentials are refused', () => {
  assert.equal(isOwnMediaUrl('https://evil.example/products/x.webp', BASES), false);
  assert.equal(isOwnMediaUrl('https://abc.supabase.co/storage/v1/object/public/brand/logo.svg', BASES), false);
  assert.equal(isOwnMediaUrl('https://abc.supabase.co/storage/v1/object/public/product-media/../prescriptions/a.pdf', BASES), false);
  assert.equal(isOwnMediaUrl('https://cdn.example.com.evil.example/x.webp', BASES), false);
  assert.equal(isOwnMediaUrl('https://user:pw@cdn.example.com/x.webp', BASES), false);
  assert.equal(isOwnMediaUrl('javascript:alert(1)', BASES), false);
  assert.equal(isOwnMediaUrl('not a url', BASES), false);
});

test('foreignMediaUrls lists only new external URLs; existing ones stay editable', () => {
  const existing = ['https://images.example/old.jpg'];
  const urls = [
    'https://abc.supabase.co/storage/v1/object/public/product-media/products/new.webp',
    'https://images.example/old.jpg',
    'https://images.example/new.jpg',
  ];
  assert.deepEqual(foreignMediaUrls(urls, existing, BASES), ['https://images.example/new.jpg']);
});

test('no configured media location means nothing to compare against', () => {
  assert.deepEqual(foreignMediaUrls(['https://images.example/new.jpg'], [], []), []);
});
