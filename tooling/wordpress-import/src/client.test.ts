import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWpClient, parseSnapshot, pickYoast } from './client';

test('Yoast: title, description, og image, and Article keywords / articleSection in order', () => {
  const y = pickYoast({
    title: 'T - Site',
    og_image: [{ url: 'https://www.example.com/wp-content/uploads/a.png' }],
    schema: { '@graph': [{ '@type': 'WebPage' }, { '@type': 'Article', keywords: ['b', 'a'], articleSection: 'Recipes' }] },
  });
  assert.deepEqual(y, { title: 'T - Site', description: null, ogImage: 'https://www.example.com/wp-content/uploads/a.png', articleSection: ['Recipes'], keywords: ['b', 'a'] });
  assert.deepEqual(pickYoast(undefined), { title: null, description: null, ogImage: null, articleSection: null, keywords: null });
});

test('fetchSnapshot pages through posts and keeps only the fields it reads', async () => {
  const requested: string[] = [];
  const wpPost = (id: number) => ({
    id,
    slug: `p${id}`,
    link: `https://www.example.com/2026/01/01/p${id}/`,
    date: '2026-01-01T00:00:00',
    date_gmt: '2026-01-01T00:00:00',
    modified_gmt: '2026-01-02T00:00:00',
    title: { rendered: `P${id}` },
    content: { rendered: '<p>x</p>' },
    excerpt: { rendered: '<p>x</p>' },
    featured_media: id === 1 ? 7 : 0,
    categories: [1],
    tags: [],
    yoast_head: '<title>big</title>',
    yoast_head_json: { title: `P${id} - Site` },
    _embedded: id === 1 ? { 'wp:featuredmedia': [{ id: 7, source_url: 'https://www.example.com/wp-content/uploads/a.png', alt_text: 'A', media_details: { width: 10, height: 5, filesize: 99, sizes: {} } }] } : {},
  });
  const fakeFetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requested.push(`${url.pathname}?page=${url.searchParams.get('page')}`);
    const json = (data: unknown, pages = 1) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'x-wp-totalpages': String(pages) } });
    if (url.pathname.endsWith('/categories')) return json([{ id: 1, slug: 'uncategorized', name: 'Uncategorized', count: 2 }]);
    if (url.pathname.endsWith('/tags')) return json([]);
    return json([wpPost(Number(url.searchParams.get('page')))], 2);
  }) as typeof fetch;

  const snap = await createWpClient({ baseUrl: 'https://www.example.com', fetch: fakeFetch, sleep: async () => {} }).fetchSnapshot();
  assert.deepEqual(snap.posts.map((p) => p.id), [1, 2]);
  assert.equal(snap.posts[0]!.yoast.title, 'P1 - Site');
  assert.equal('yoast_head' in snap.posts[0]!, false);
  assert.deepEqual(snap.media.map((m) => [m.id, m.altText, m.filesize]), [[7, 'A', 99]]);
  assert.deepEqual(requested.filter((r) => r.includes('/posts')), ['/wp-json/wp/v2/posts?page=1', '/wp-json/wp/v2/posts?page=2']);
  assert.deepEqual(parseSnapshot(JSON.stringify(snap)).posts.length, 2);
  assert.throws(() => parseSnapshot('{"version":2}'), /Not a WordPress import snapshot/);
});

test('pickPageMeta reads both descriptions, decoded, from the head only', async () => {
  const { pickPageMeta } = await import('./client');
  const page = `<html><head><meta property="og:description" content="OG &amp; text"><meta content='Liver &amp; diet &#8211; a guide' name="description" /></head><body><meta name="description" content="in body"></body></html>`;
  assert.deepEqual(pickPageMeta(page), { description: 'Liver & diet – a guide', ogDescription: 'OG & text' });
  assert.deepEqual(pickPageMeta('<html><head><title>x</title></head><body></body></html>'), { description: null, ogDescription: null });
  assert.equal(pickPageMeta('<head><meta name="description" content="  "></head>').description, null);
});
