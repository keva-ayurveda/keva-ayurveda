import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildButtons,
  buildCtaUrl,
  buildImage,
  buildList,
  buildRequestPayload,
  buildText,
  buildVideo,
  trimTo,
} from './lib/whatsapp-messages';

/** WhatsApp session-message builders (docs/plans/whatsapp-cloud-api.md Phase 1). No network. */

const long = (n: number) => 'x'.repeat(n);

/** Asserts `s` was cut to exactly `max` characters and ends in "…". */
function assertTrimmed(s: string | undefined, max: number) {
  assert.ok(s, 'value missing');
  assert.equal(s.length, max);
  assert.ok(s.endsWith('…'));
}

const row = (id: string, title = id) => ({ id, title });

test('trimTo leaves short text alone and never splits an emoji', () => {
  assert.equal(trimTo('hello', 5), 'hello');
  assert.equal(trimTo('hello!', 5), 'hell…');
  // A surrogate pair straddling the cut is dropped whole rather than left half-encoded.
  assert.equal(trimTo('abc😀def', 5), 'abc…');
});

test('text body trims to 4096', () => {
  const m = buildText(long(5000));
  assertTrimmed(m.text.body, 4096);
  assert.equal(m.text.preview_url, false);
  assert.equal(buildText('hi', { previewUrl: true }).text.preview_url, true);
});

test('image and video captions trim to 1024; media goes by link only', () => {
  const img = buildImage({
    link: 'https://cdn.example/a.jpg',
    caption: long(2000),
  });
  assertTrimmed(img.image.caption, 1024);
  assert.equal(img.image.link, 'https://cdn.example/a.jpg');
  assert.ok(!('id' in img.image));
  const vid = buildVideo({
    link: 'https://cdn.example/a.mp4',
    caption: long(2000),
  });
  assertTrimmed(vid.video.caption, 1024);
  assert.ok(!('id' in vid.video));
  assert.ok(!('caption' in buildImage({ link: 'https://cdn.example/a.jpg' }).image));
});

test('reply buttons: title trims to 20, footer to 60', () => {
  const m = buildButtons({
    body: 'Pick one',
    footer: long(100),
    buttons: [row('a', long(30)), row('b')],
  });
  assertTrimmed(m.interactive.action.buttons[0]?.reply.title, 20);
  assertTrimmed(m.interactive.footer?.text, 60);
  assert.deepEqual(m.interactive.action.buttons[1], {
    type: 'reply',
    reply: { id: 'b', title: 'b' },
  });
});

test('a 4th reply button is refused', () => {
  assert.throws(
    () =>
      buildButtons({
        body: 'b',
        buttons: [row('a'), row('b'), row('c'), row('d')],
      }),
    /at most 3/,
  );
});

test('duplicate reply button ids are refused', () => {
  assert.throws(() => buildButtons({ body: 'b', buttons: [row('a', 'One'), row('a', 'Two')] }), /duplicate button id/);
});

test('list: row title 24, description 72, button 20, footer 60', () => {
  const m = buildList({
    body: 'Choose',
    button: long(30),
    footer: long(100),
    sections: [{ rows: [{ id: 'r1', title: long(40), description: long(100) }] }],
  });
  const r = m.interactive.action.sections[0]?.rows[0];
  assertTrimmed(r?.title, 24);
  assertTrimmed(r?.description, 72);
  assertTrimmed(m.interactive.action.button, 20);
  assertTrimmed(m.interactive.footer?.text, 60);
});

test('an 11th list row, counted across sections, is refused', () => {
  const rows = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => row(`${prefix}${i}`));
  assert.doesNotThrow(() =>
    buildList({
      body: 'b',
      button: 'Menu',
      sections: [{ title: 'A', rows: rows('a', 10) }],
    }),
  );
  assert.throws(
    () =>
      buildList({
        body: 'b',
        button: 'Menu',
        sections: [
          { title: 'A', rows: rows('a', 6) },
          { title: 'B', rows: rows('b', 5) },
        ],
      }),
    /at most 10/,
  );
});

test('cta_url display text trims to 20', () => {
  const m = buildCtaUrl({
    body: 'Track it',
    displayText: long(40),
    url: 'https://shop.example/track',
  });
  assertTrimmed(m.interactive.action.parameters.display_text, 20);
  assert.equal(m.interactive.action.name, 'cta_url');
  assert.equal(m.interactive.action.parameters.url, 'https://shop.example/track');
});

test('request payload uses `to` with a phone and `recipient` without one', () => {
  const body = buildText('hi');
  const withPhone = buildRequestPayload({ phone: '+91 98765 43210', userId: 'IN.123' }, body);
  assert.equal(withPhone.to, '919876543210');
  assert.ok(!('recipient' in withPhone));
  assert.equal(withPhone.messaging_product, 'whatsapp');
  assert.equal(withPhone.recipient_type, 'individual');
  assert.equal(withPhone.type, 'text');

  const withoutPhone = buildRequestPayload({ userId: 'IN.123' }, body);
  assert.equal(withoutPhone.recipient, 'IN.123');
  assert.ok(!('to' in withoutPhone));

  assert.throws(() => buildRequestPayload({}, body), /invalid_recipient/);
});
