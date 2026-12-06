import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttp } from './client';
import { post, snapshot } from './fixtures';
import { applyImageUrls, candidatesFor, createStorage, objectPathFor, planImages, publicMediaBase, publicUrlFor, sniffImage, toWebp } from './images';
import { mapSnapshot, siteHosts } from './map';
import type { WpMedia } from './types';

const hosts = siteHosts('https://www.example.com/');
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test('object path is derived from the WordPress URL and stable', () => {
  assert.equal(objectPathFor('https://www.example.com/wp-content/uploads/2026/12/9-kv5-1.png'), 'blogs/2026-12-9-kv5-1-png.webp');
  const odd = objectPathFor('https://www.example.com/wp-content/uploads/2026/06/Chat%20Image,%202026.png');
  assert.match(odd, /^blogs\/2026-06-Chat-Image-2026-[0-9a-f]{10}-png\.webp$/);
  assert.equal(odd, objectPathFor('https://www.example.com/wp-content/uploads/2026/06/Chat%20Image,%202026.png'));
});

test('a heavy original falls back to the widest rendition that fits', () => {
  const size = (width: number, filesize: number | null) => ({ width, height: width, filesize, mimeType: 'image/png', sourceUrl: `https://www.example.com/wp-content/uploads/a-${width}.png` });
  const media: WpMedia = { id: 1, sourceUrl: 'https://www.example.com/wp-content/uploads/a.png', altText: '', mimeType: 'image/png', width: 2500, height: 2500, filesize: 5_000_000, sizes: [size(300, 30_000), size(2048, 2_500_000), size(1536, 500_000)] };
  assert.deepEqual(candidatesFor(media).map((u) => u.split('/').pop()), ['a-1536.png', 'a-300.png', 'a.png']);
  assert.deepEqual(candidatesFor({ ...media, filesize: 100_000 }), [media.sourceUrl]);
  assert.equal(candidatesFor({ ...media, filesize: null })[0], media.sourceUrl);
});

test('plan lists featured and body uploads once each, and leaves other hosts alone', () => {
  const body = '<p><img src="https://www.example.com/wp-content/uploads/2026/04/in-body-1024x768.jpeg" alt="x"><img src="https://s.w.org/emoji/1f642.svg" alt=":)"></p>';
  const { posts } = mapSnapshot(snapshot([post({ id: 1, slug: 'a', featuredMedia: 500, contentRendered: body }), post({ id: 2, slug: 'b', contentRendered: body })]));
  const plan = planImages(posts, snapshot([]).media, hosts);
  assert.deepEqual(plan.images.map((i) => [i.kind, i.objectPath, i.posts]), [
    ['featured', 'blogs/2026-10-cover-png.webp', ['a']],
    ['body', 'blogs/2026-04-in-body-1024x768-jpeg.webp', ['a', 'b']],
  ]);
  assert.equal(plan.external.length, 2);

  const base = publicMediaBase({ SUPABASE_URL: 'https://proj.supabase.co/' })!;
  assert.equal(base, 'https://proj.supabase.co/storage/v1/object/public/product-media');
  assert.equal(publicMediaBase({ SUPABASE_URL: 'https://proj.supabase.co', MEDIA_CDN_URL: 'https://cdn.example.com/' }), 'https://cdn.example.com');
  assert.equal(publicMediaBase({}), null);

  const urls = new Map(plan.images.map((i) => [i.sourceUrl, publicUrlFor(base, i.objectPath)]));
  const moved = applyImageUrls(posts[0]!, urls);
  assert.equal(moved.coverImage, `${base}/blogs/2026-10-cover-png.webp`);
  assert.match(moved.body, new RegExp(`src="${base}/blogs/2026-04-in-body-1024x768-jpeg.webp"`));
  assert.match(moved.body, /src="https:\/\/s\.w\.org\/emoji\/1f642\.svg"/);
});

test('image type comes from the bytes', () => {
  assert.equal(sniffImage(PNG), 'image/png');
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')), null);
  assert.equal(sniffImage(new TextEncoder().encode('GIF89a')), null);
});

test('storage.ensure skips an object that exists, uploads one that does not, and refuses a non-image', async () => {
  const calls: string[] = [];
  const stored = new Set(['blogs/2026-10-there-png.webp']);
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${url.host}${url.pathname}`);
    if (url.host === 'proj.supabase.co') {
      const path = url.pathname.replace(/^\/storage\/v1\/object\/(public\/)?product-media\//, '');
      if (method === 'HEAD') return new Response(null, { status: stored.has(path) ? 200 : 400 });
      assert.equal((init!.headers as Record<string, string>)['content-type'], 'image/webp');
      assert.equal((init!.headers as Record<string, string>)['x-upsert'], 'false');
      stored.add(path);
      return new Response('{}', { status: 200 });
    }
    return url.pathname.endsWith('page.png') ? new Response('<html>not an image</html>', { status: 200 }) : new Response(PNG, { status: 200 });
  }) as typeof fetch;
  const storage = createStorage({
    supabaseUrl: 'https://proj.supabase.co',
    serviceRoleKey: 'test-key',
    publicBase: 'https://proj.supabase.co/storage/v1/object/public/product-media',
    http: createHttp({ fetch: fakeFetch, sleep: async () => {} }),
    // The real converter (sharp) is exercised by the next test; here the bytes pass through.
    convert: async (data) => new Uint8Array(data),
  });
  const image = (name: string) => {
    const sourceUrl = `https://www.example.com/wp-content/uploads/2026/10/${name}`;
    return { sourceUrl, kind: 'featured' as const, posts: ['a'], objectPath: objectPathFor(sourceUrl), candidates: [sourceUrl], bytes: null, problem: null, note: null };
  };

  assert.equal((await storage.ensure(image('there.png'))).status, 'exists');
  const up = await storage.ensure(image('new.png'));
  assert.deepEqual([up.status, 'url' in up && up.url], ['uploaded', 'https://proj.supabase.co/storage/v1/object/public/product-media/blogs/2026-10-new-png.webp']);
  assert.equal((await storage.ensure(image('new.png'))).status, 'uploaded', 'second call is answered from memory');
  assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1);
  const bad = await storage.ensure(image('page.png'));
  assert.equal(bad.status, 'failed');
  assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1, 'a non-image is never uploaded');
});

test('toWebp converts a real image to WebP and never widens or exceeds the width cap', async () => {
  const { default: sharp } = await import('sharp');
  const png = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#3a6b4f' } }).png().toBuffer();
  const out = await toWebp(png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer);
  assert.equal(sniffImage(out), 'image/webp');
  const meta = await sharp(out).metadata();
  assert.equal(meta.width, 1600);
  assert.equal(meta.height, 800);
});
