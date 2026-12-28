import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUILT_IN_POSTER_JPEG,
  SWARNABINDU_TEMPLATE,
  isTemplateMissing,
  notifySwarnabinduDatesWith,
  posterJpegUrl,
  type SwarnabinduNotifyDeps,
} from './lib/swarnabindu-notify';
import { WhatsAppError } from './lib/whatsapp';

const poster = { url: 'https://s.test/p.webp', alt: 'Dates', width: 800, height: 1200 };
const saved = (p: Partial<typeof poster> & { jpegUrl?: string }) => ({ dates: ['2027-01-10'], poster: { ...poster, ...p } });

test('poster jpeg: nothing saved gives the built-in JPEG on the site', () => {
  assert.equal(posterJpegUrl(null, 'https://k.test'), 'https://k.test/swarnabindu/dates-2027.jpg');
  assert.equal(BUILT_IN_POSTER_JPEG, '/swarnabindu/dates-2027.jpg');
});

test('poster jpeg: a saved jpegUrl wins', () => {
  assert.equal(posterJpegUrl(saved({ jpegUrl: 'https://s.test/p.jpg' }), 'https://k.test'), 'https://s.test/p.jpg');
});

test('poster jpeg: an older saved WebP poster (no jpegUrl) never goes out; the built-in JPEG does', () => {
  assert.equal(posterJpegUrl(saved({}), 'https://k.test'), 'https://k.test/swarnabindu/dates-2027.jpg');
  assert.equal(posterJpegUrl({ dates: ['2027-01-10'], poster: null }, 'https://k.test/'), 'https://k.test/swarnabindu/dates-2027.jpg');
});

test('poster jpeg: a saved .jpg url is used as is', () => {
  assert.equal(posterJpegUrl(saved({ url: 'https://s.test/q.jpg' }), 'https://k.test'), 'https://s.test/q.jpg');
  assert.equal(posterJpegUrl(saved({ url: 'https://s.test/q.JPEG?v=2' }), 'https://k.test'), 'https://s.test/q.JPEG?v=2');
});

test('template missing: only 132001 and 132000', () => {
  assert.equal(isTemplateMissing(new WhatsAppError('x', { code: '132001', httpStatus: 404 })), true);
  assert.equal(isTemplateMissing(new WhatsAppError('x', { code: '132000', httpStatus: 400 })), true);
  assert.equal(isTemplateMissing(new WhatsAppError('x', { code: '131026', httpStatus: 400 })), false);
  assert.equal(isTemplateMissing(new Error('boom')), false);
});

test('swarnabindu_dates is in the brand list with an image header and one variable', () => {
  const file = JSON.parse(readFileSync(new URL('../../../brand/whatsapp/templates.json', import.meta.url), 'utf8')) as {
    defaultLanguage: string;
    templates: { name: string; category?: string; body?: string; header?: { format: string } }[];
  };
  const t = file.templates.find((x) => x.name === SWARNABINDU_TEMPLATE.name);
  assert.ok(t, 'swarnabindu_dates is in brand/whatsapp/templates.json');
  assert.equal(file.defaultLanguage, SWARNABINDU_TEMPLATE.language);
  assert.equal(t.category, 'utility');
  assert.equal(t.header?.format, 'IMAGE');
  assert.deepEqual(t.body?.match(/\{\{\d+\}\}/g), ['{{1}}']);
  assert.equal(
    t.body,
    'Hello {{1}}, thank you for your interest in Swarnabindu Prashana at Keva Ayurveda. The upcoming dates are in the image above. Reply here or call us to book a slot.',
  );
});

// --- the orchestration, with injected dependencies ---
const who = { name: 'Asha', phone: '+919876543210' };
function setup(over: Partial<SwarnabinduNotifyDeps> = {}) {
  const sent: any[] = [];
  const fallbacks: string[] = [];
  const warns: any[][] = [];
  const log = { warn: (...a: any[]) => void warns.push(a) } as any;
  const deps: SwarnabinduNotifyDeps = {
    configured: true,
    siteUrl: 'https://k.test',
    isOptedOut: async () => false,
    isAllowed: () => true,
    readPoster: async () => null,
    send: async (a) => void sent.push(a),
    checkImage: async () => true,
    fallback: async (id) => void fallbacks.push(id),
    ...over,
  };
  return { deps, sent, fallbacks, warns, log };
}

test('notify: success sends the poster template with the JPEG header and no fallback', async () => {
  const t = setup();
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].template, 'swarnabindu_dates');
  assert.deepEqual(t.sent[0].headerImage, { link: 'https://k.test/swarnabindu/dates-2027.jpg' });
  assert.deepEqual(t.sent[0].bodyParams, ['Asha']);
  assert.equal(t.fallbacks.length, 0);
});

test('notify: updates unticked, STOP, or not on the allowlist send nothing and do not fall back', async () => {
  for (const [to, over] of [
    [{ ...who, whatsappUpdates: false }, {}],
    [who, { isOptedOut: async () => true }],
    [who, { isAllowed: () => false }],
    [who, { configured: false }],
  ] as const) {
    const t = setup(over);
    await notifySwarnabinduDatesWith(t.deps, 'a1', to, t.log);
    assert.equal(t.sent.length, 0);
    assert.equal(t.fallbacks.length, 0);
  }
});

test('notify: template missing (132001) falls back once; the log carries only the id and the code', async () => {
  const t = setup({ send: async () => { throw new WhatsAppError('Template name does not exist', { code: '132001', httpStatus: 404 }); } });
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.deepEqual(t.fallbacks, ['a1']);
  assert.equal(t.warns.length, 1);
  assert.deepEqual(t.warns[0]?.[0], { appointment: 'a1', err: '132001' });
  assert.ok(!JSON.stringify(t.warns).includes('Asha'));
  assert.ok(!JSON.stringify(t.warns).includes('9876543210'));
});

test('notify: any other send error also falls back once', async () => {
  const t = setup({ send: async () => { throw new Error('socket hang up'); } });
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.deepEqual(t.fallbacks, ['a1']);
});

test('notify: a poster read failure still sends, with the built-in JPEG', async () => {
  const t = setup({ readPoster: async () => { throw new Error('db down'); } });
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].headerImage.link, 'https://k.test/swarnabindu/dates-2027.jpg');
  assert.equal(t.fallbacks.length, 0);
});

test('notify: a saved WebP-only poster sends the built-in JPEG, a saved jpegUrl is sent as is', async () => {
  const a = setup({ readPoster: async () => saved({}) });
  await notifySwarnabinduDatesWith(a.deps, 'a1', who, a.log);
  assert.equal(a.sent[0].headerImage.link, 'https://k.test/swarnabindu/dates-2027.jpg');
  const b = setup({ readPoster: async () => saved({ jpegUrl: 'https://s.test/p.jpg' }) });
  await notifySwarnabinduDatesWith(b.deps, 'a1', who, b.log);
  assert.equal(b.sent[0].headerImage.link, 'https://s.test/p.jpg');
});

test('notify: poster unreachable falls back once, does not send, logs only the id and poster_unreachable', async () => {
  const t = setup({ checkImage: async () => false });
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.equal(t.sent.length, 0);
  assert.deepEqual(t.fallbacks, ['a1']);
  assert.equal(t.warns.length, 1);
  assert.deepEqual(t.warns[0]?.[0], { appointment: 'a1', err: 'poster_unreachable' });
});

test('notify: poster reachable sends as before', async () => {
  const t = setup({ checkImage: async () => true });
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.equal(t.sent.length, 1);
  assert.equal(t.fallbacks.length, 0);
});

test('notify: a skipped enquiry never checks the poster', async () => {
  let checked = 0;
  const t = setup({ isAllowed: () => false, checkImage: async () => { checked++; return true; } });
  await notifySwarnabinduDatesWith(t.deps, 'a1', who, t.log);
  assert.equal(checked, 0);
});
