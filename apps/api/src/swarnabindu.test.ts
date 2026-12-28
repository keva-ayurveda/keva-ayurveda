/** Swarnabindu dates (Keva-owned; see SWARNABINDU.md): what the admin may save. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foreignMediaUrls } from './lib/media-url';
import { posterMediaUrls, readSwarnabindu, swarnabinduInput, swarnabinduYear } from './lib/swarnabindu';

const poster = { url: 'https://example.supabase.co/storage/v1/object/public/product-media/swarnabindu/a.webp', alt: 'Poster', width: 1130, height: 1600 };

test('dates are stored in calendar order, with the poster', () => {
  const r = swarnabinduInput.safeParse({ dates: ['2027-03-18', '2027-01-23', '2027-02-19'], poster });
  assert.ok(r.success);
  assert.deepEqual(r.data.dates, ['2027-01-23', '2027-02-19', '2027-03-18']);
  assert.equal(swarnabinduYear(r.data), 2027);
});

test('a poster is optional', () => {
  assert.ok(swarnabinduInput.safeParse({ dates: ['2027-01-23'], poster: null }).success);
});

test('refused: no dates, a made-up date, two years, a repeated date, a bad poster', () => {
  const bad = [
    { dates: [], poster: null },
    { dates: ['2027-02-30'], poster: null },
    { dates: ['23-01-2027'], poster: null },
    { dates: ['2027-12-17', '2028-01-10'], poster: null },
    { dates: ['2027-01-23', '2027-01-23'], poster: null },
    { dates: ['2027-01-23'], poster: { ...poster, url: 'not a url' } },
    { dates: ['2027-01-23'], poster: { ...poster, alt: '' } },
  ];
  for (const b of bad) assert.equal(swarnabinduInput.safeParse(b).success, false, JSON.stringify(b));
});

test('a stored block that no longer passes reads as nothing', () => {
  assert.equal(readSwarnabindu({ hello: 1 }), null);
  assert.equal(readSwarnabindu(null), null);
  assert.deepEqual(readSwarnabindu({ dates: ['2027-01-23'], poster: null })?.dates, ['2027-01-23']);
});

test('posterMediaUrls lists the page image and the JPEG copy, so a foreign jpegUrl is caught', () => {
  const bases = ['https://example.supabase.co/storage/v1/object/public/product-media/'];
  assert.deepEqual(posterMediaUrls(null), []);
  assert.deepEqual(posterMediaUrls(poster), [poster.url]);
  const evil = { ...poster, jpegUrl: 'https://evil.example/x.jpg' };
  assert.deepEqual(posterMediaUrls(evil), [poster.url, 'https://evil.example/x.jpg']);
  assert.deepEqual(foreignMediaUrls(posterMediaUrls(evil), posterMediaUrls(poster), bases), ['https://evil.example/x.jpg']);
  // already saved: stays editable
  assert.deepEqual(foreignMediaUrls(posterMediaUrls(evil), posterMediaUrls(evil), bases), []);
});
