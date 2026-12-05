import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RETURN_PHOTOS,
  RETURN_PHOTO_MIME_TYPES,
  newReturnPhotoPath,
  photoTypeForOwnPath,
  signReturnPhotos,
  verifyReturnPhotos,
} from './lib/returns';

/**
 * Return photos (COM-08). Runs without Supabase: only the checks that happen before storage is
 * touched are exercised here — path ownership is the security boundary.
 */

const USER = '11111111-2222-4333-8444-555555555555';
const OTHER_USER = '99999999-2222-4333-8444-555555555555';
const ORDER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const OTHER_ORDER = 'ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const FILE = '0f0e0d0c-0b0a-4909-8807-060504030201';

test('a new photo path is <userId>/<orderId>/<uuid>.<ext> and maps back to its type', () => {
  for (const type of RETURN_PHOTO_MIME_TYPES) {
    const path = newReturnPhotoPath(USER, ORDER, type);
    assert.match(path, new RegExp(`^${USER}/${ORDER}/[0-9a-f-]{36}\\.(jpg|png|webp|heic)$`));
    assert.equal(photoTypeForOwnPath(USER, ORDER, path), type);
  }
  assert.notEqual(newReturnPhotoPath(USER, ORDER, 'image/jpeg'), newReturnPhotoPath(USER, ORDER, 'image/jpeg'));
});

test('ids are compared case-insensitively', () => {
  const path = newReturnPhotoPath(USER.toUpperCase(), ORDER.toUpperCase(), 'image/png');
  assert.equal(photoTypeForOwnPath(USER, ORDER, path), 'image/png');
});

test('only a path issued to this customer for this order is accepted', () => {
  const own = `${USER}/${ORDER}/${FILE}.jpg`;
  assert.equal(photoTypeForOwnPath(USER, ORDER, own), 'image/jpeg');
  assert.equal(photoTypeForOwnPath(OTHER_USER, ORDER, own), null, "another customer's photo");
  assert.equal(photoTypeForOwnPath(USER, OTHER_ORDER, own), null, 'a photo for another order');
  for (const bad of [
    `${USER}/${ORDER}/${FILE}.gif`,
    `${USER}/${ORDER}/${FILE}.JPG`,
    `${USER}/${ORDER}/../${OTHER_USER}/${FILE}.jpg`,
    `${USER}/${ORDER}/sub/${FILE}.jpg`,
    `/${USER}/${ORDER}/${FILE}.jpg`,
    `${USER}/${ORDER}/${FILE}.jpg?x=1`,
    `${USER}/${ORDER}/not-a-uuid.jpg`,
    `${USER}/${ORDER}/${FILE}.jpg\n`,
  ]) {
    assert.equal(photoTypeForOwnPath(USER, ORDER, bad), null, bad);
  }
});

test('verifyReturnPhotos: no photos is fine; a foreign path is refused before storage is asked', async () => {
  assert.equal(await verifyReturnPhotos(USER, ORDER, []), null);
  assert.equal(
    await verifyReturnPhotos(USER, ORDER, [`${USER}/${ORDER}/${FILE}.jpg`, `${OTHER_USER}/${ORDER}/${FILE}.jpg`]),
    'invalid_photo',
  );
});

test('the customer view only signs photos in that customer’s own folder', async () => {
  assert.deepEqual(await signReturnPhotos([`${OTHER_USER}/${ORDER}/${FILE}.jpg`], USER), []);
  assert.deepEqual(await signReturnPhotos([], USER), []);
});

test('a return takes at most 5 photos', () => {
  assert.equal(MAX_RETURN_PHOTOS, 5);
});
