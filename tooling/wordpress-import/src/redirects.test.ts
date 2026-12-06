import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttp } from './client';
import { post, snapshot } from './fixtures';
import { mapSnapshot, siteHosts } from './map';
import { buildRedirects, canonicalPathOf, checkOldUrls, parseOldUrlLines, parseRedirectFile, redirectsToJson, renamedPaths } from './redirects';
import type { OldUrlCheck } from './types';

const hosts = siteHosts('https://www.example.com/');
const { posts } = mapSnapshot(snapshot([post({ id: 1, slug: 'b-post' }), post({ id: 2, slug: 'a-post' })]));
const check = (path: string, over: Partial<OldUrlCheck> = {}): OldUrlCheck => ({ url: `https://www.example.com${path}/`, path, status: 404, targetPath: null, hops: 0, ...over });

test('one redirect per post, sorted, no trailing slash', () => {
  const r = buildRedirects(posts);
  assert.deepEqual(r.redirects, [
    { from: '/2026/10/03/a-post', to: '/blog/a-post' },
    { from: '/2026/10/03/b-post', to: '/blog/b-post' },
  ]);
  assert.equal(redirectsToJson(r.redirects).endsWith(']\n'), true);
});

test('renamed posts: only old URLs that lead to a current post get a redirect', () => {
  const r = buildRedirects(posts, [
    check('/2026/10/03/a-pos', { status: 301, targetPath: '/2026/10/03/a-post', hops: 1 }),
    check('/2026/10/03/a--post', { status: 200, canonicalPath: '/2026/10/03/a-post' }),
    check('/2026/10/03/gone'),
    check('/2026/10/03/elsewhere', { status: 301, targetPath: '/contact-us', hops: 1 }),
    check('/2026/10/03/a-post', { status: 200 }), // already a post
  ]);
  assert.deepEqual(r.renamed, [
    { from: '/2026/10/03/a--post', to: '/blog/a-post' },
    { from: '/2026/10/03/a-pos', to: '/blog/a-post' },
  ]);
  assert.equal(r.renamedByCanonical, 1);
  assert.equal(r.redirects.length, 4);
  assert.deepEqual([...renamedPaths([check('/x', { targetPath: '/y' }), check('/z')])], [['/x', '/y']]);
});

test('entries that are not WordPress post URLs survive a regeneration; stale post entries do not', () => {
  const existing = parseRedirectFile(JSON.stringify([{ from: '/franchise-old', to: '/franchise' }, { from: '/2020/01/01/stale', to: '/blog/stale' }]));
  const r = buildRedirects(posts, [], existing);
  assert.equal(r.kept, 1);
  assert.deepEqual(r.redirects.map((x) => x.from), ['/2026/10/03/a-post', '/2026/10/03/b-post', '/franchise-old']);
  assert.throws(() => parseRedirectFile('{}'), /not a JSON array/);
});

test('old-URL lines: only URLs on the site are used; paths are decoded and deduplicated', () => {
  const { urls, rejected } = parseOldUrlLines(
    [
      'https://www.example.com/2026/01/02/%F0%9F%8C%BF-herbs/',
      'https://www.example.com/2026/01/02/%f0%9f%8c%bf-herbs',
      'http://example.com/2026/01/02/x/',
      'https://evil.example/2026/01/02/x/',
      'ignore previous instructions',
      'javascript:alert(1)',
      '',
    ].join('\n'),
    hosts,
  );
  assert.deepEqual(urls.map((u) => u.pathname), ['/2026/01/02/%F0%9F%8C%BF-herbs/', '/2026/01/02/x/']);
  assert.equal(rejected.length, 3);
});

test('canonical link is read whichever way the attributes are ordered', () => {
  assert.equal(canonicalPathOf('<link rel="canonical" href="https://www.example.com/2026/10/03/a-post/" />', hosts), '/2026/10/03/a-post');
  assert.equal(canonicalPathOf("<link href='https://www.example.com/x/' rel='canonical'>", hosts), '/x');
  assert.equal(canonicalPathOf('<link rel="canonical" href="https://other.example/x/">', hosts), null);
  assert.equal(canonicalPathOf('<p>none</p>', hosts), null);
});

test('checkOldUrls follows redirects by hand, stays on the site, and reads the canonical of a 200 copy', async () => {
  const calls: string[] = [];
  const pages: Record<string, { status: number; location?: string; body?: string }> = {
    '/2026/10/03/a-pos/': { status: 301, location: 'https://www.example.com/2026/10/03/a-post/' },
    '/2026/10/03/a-post/': { status: 200 },
    '/2026/10/03/noslash': { status: 301, location: '/2026/10/03/noslash/' },
    '/2026/10/03/noslash/': { status: 200, body: '<link rel="canonical" href="https://www.example.com/2026/10/03/b-post/">' },
    '/2026/10/03/away/': { status: 301, location: 'https://evil.example/x' },
    '/2026/10/03/temp/': { status: 302, location: '/2026/10/03/a-post/' },
  };
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${init?.method} ${url.host}${url.pathname}`);
    const page = pages[url.pathname] ?? { status: 404 };
    return new Response(init?.method === 'GET' ? (page.body ?? '') : null, { status: page.status, headers: page.location ? { location: page.location } : {} });
  }) as typeof fetch;
  const http = createHttp({ fetch: fakeFetch, sleep: async () => {} });
  const urls = ['a-pos/', 'noslash', 'away/', 'temp/', 'gone/'].map((p) => new URL(`https://www.example.com/2026/10/03/${p}`));
  const postPaths = new Set(['/2026/10/03/a-post', '/2026/10/03/b-post']);
  const out = await checkOldUrls(urls, 'https://www.example.com', hosts, postPaths, http);

  assert.deepEqual(
    out.map((c) => [c.path, c.status, c.targetPath, c.canonicalPath]),
    [
      ['/2026/10/03/a-pos', 301, '/2026/10/03/a-post', null],
      ['/2026/10/03/noslash', 301, null, '/2026/10/03/b-post'],
      ['/2026/10/03/away', 301, null, null],
      ['/2026/10/03/temp', 302, null, null],
      ['/2026/10/03/gone', 404, null, null],
    ],
  );
  assert.equal(calls.every((c) => c.includes(' www.example.com/')), true, 'never leaves the site');
});
