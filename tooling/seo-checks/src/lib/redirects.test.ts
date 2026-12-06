import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type FetchHop,
  type RedirectCase,
  buildCases,
  evaluateChain,
  followChain,
  isSlashNormalisation,
  matchesPattern,
  patternTarget,
  TAG_TARGET,
  parseUrlList,
  summarise,
  toPath,
  validateEntries,
} from './redirects';

const BASE = 'https://staging.example.com';
const ENTRIES = [
  { from: '/2026/10/03/fatty-liver', to: '/blog/fatty-liver' },
  { from: '/2025/12/17/curd-old-name', to: '/blog/curd' },
];

/** A fake site: path → [status, location]. Anything else is a 404. Counts requests. */
function fakeSite(routes: Record<string, [number, string?]>): { fetchHop: FetchHop; calls: string[] } {
  const calls: string[] = [];
  const fetchHop: FetchHop = async (url) => {
    calls.push(url);
    const u = new URL(url);
    const hit = routes[u.pathname + u.search];
    if (!hit) return { status: 404, location: null };
    if (hit[0] === 0) throw new Error('connect ECONNREFUSED');
    return { status: hit[0], location: hit[1] ?? null };
  };
  return { fetchHop, calls };
}

async function run(c: RedirectCase, routes: Record<string, [number, string?]>) {
  const chain = await followChain(`${BASE}${c.path}`, fakeSite(routes).fetchHop);
  return { chain, ...evaluateChain(c, chain, BASE) };
}

const mapped = (path: string, expected = '/blog/fatty-liver'): RedirectCase => ({ path, kind: 'mapped', expected, priority: false });

test('pass: one 301 to the expected page, which answers 200', async () => {
  const r = await run(mapped('/2026/10/03/fatty-liver/'), {
    '/2026/10/03/fatty-liver/': [301, '/blog/fatty-liver'],
    '/blog/fatty-liver': [200],
  });
  assert.equal(r.pass, true);
  assert.equal(r.reason, '301 → /blog/fatty-liver → 200');
  assert.deepEqual(r.chain.map((h) => h.status), [301, 200]);
});

test('pass: absolute Location on the same origin', async () => {
  const r = await run(mapped('/2026/10/03/fatty-liver'), {
    '/2026/10/03/fatty-liver': [301, `${BASE}/blog/fatty-liver`],
    '/blog/fatty-liver': [200],
  });
  assert.equal(r.pass, true);
});

test('fail: 308 slash clean-up before the lookup makes two hops', async () => {
  const r = await run(mapped('/2026/10/03/fatty-liver/'), {
    '/2026/10/03/fatty-liver/': [308, '/2026/10/03/fatty-liver'],
    '/2026/10/03/fatty-liver': [301, '/blog/fatty-liver'],
    '/blog/fatty-liver': [200],
  });
  assert.equal(r.pass, false);
  assert.match(r.reason, /308 trailing-slash redirect fired before the redirect lookup/);
  assert.deepEqual(r.chain.map((h) => h.status), [308, 301, 200]);
});

test('fail: 302, 307 and 308 to the right page are not a 301', async () => {
  for (const status of [302, 307, 308]) {
    const r = await run(mapped('/2026/10/03/fatty-liver'), {
      '/2026/10/03/fatty-liver': [status, '/blog/fatty-liver'],
      '/blog/fatty-liver': [200],
    });
    assert.equal(r.pass, false, String(status));
    assert.match(r.reason, new RegExp(`first response is ${status}, must be 301`));
  }
});

test('fail: no redirect at all (404 or 200)', async () => {
  assert.match((await run(mapped('/2026/10/03/fatty-liver'), {})).reason, /no redirect: got 404/);
  assert.match((await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [200] })).reason, /no redirect: got 200/);
});

test('fail: wrong target, trailing slash on target, other host, missing Location', async () => {
  const wrong = await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [301, '/blog'], '/blog': [200] });
  assert.match(wrong.reason, /301 goes to \/blog, expected \/blog\/fatty-liver/);

  const slash = await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [301, '/blog/fatty-liver/'] });
  assert.match(slash.reason, /301 goes to \/blog\/fatty-liver\/, expected/);

  const host = await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [301, 'https://www.example.org/blog/fatty-liver'] });
  assert.match(host.reason, /Location leaves the site: https:\/\/www\.example\.org/);

  const none = await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [301] });
  assert.equal(none.reason, '301 without a Location header');
});

test('fail: target is not a 200, or redirects again', async () => {
  const gone = await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [301, '/blog/fatty-liver'] });
  assert.match(gone.reason, /target \/blog\/fatty-liver returns 404, expected 200/);

  const again = await run(mapped('/2026/10/03/fatty-liver'), {
    '/2026/10/03/fatty-liver': [301, '/blog/fatty-liver'],
    '/blog/fatty-liver': [308, '/blog/fatty-liver-2'],
    '/blog/fatty-liver-2': [200],
  });
  assert.match(again.reason, /redirects again \(308 → \/blog\/fatty-liver-2\): more than one hop/);
});

test('fail: network error is reported, not thrown', async () => {
  const r = await run(mapped('/2026/10/03/fatty-liver'), { '/2026/10/03/fatty-liver': [0] });
  assert.equal(r.pass, false);
  assert.match(r.reason, /request failed: connect ECONNREFUSED/);
});

test('followChain stops at maxHops on a loop', async () => {
  const { fetchHop, calls } = fakeSite({ '/a': [301, '/b'], '/b': [301, '/a'] });
  const chain = await followChain(`${BASE}/a`, fetchHop, 4);
  assert.equal(chain.length, 4);
  assert.equal(calls.length, 4);
});

test('observe: recorded, never failed; 308 slash clean-up is called acceptable', async () => {
  const c: RedirectCase = { path: '/about-us/', kind: 'observe', expected: null, priority: false };
  const ok = await run(c, { '/about-us/': [308, '/about-us'], '/about-us': [200] });
  assert.equal(ok.pass, true);
  assert.equal(ok.reason, 'recorded only: ends in 200');
  assert.match(ok.notes[0]!, /308 used for trailing-slash normalisation of a path with no mapping: acceptable/);

  const dead = await run({ ...c, path: '/old-gone' }, {});
  assert.equal(dead.pass, true);
  assert.equal(dead.reason, 'recorded only: ends in 404');
});

test('isSlashNormalisation', () => {
  assert.equal(isSlashNormalisation({ url: `${BASE}/a/`, status: 308, location: '/a' }), true);
  assert.equal(isSlashNormalisation({ url: `${BASE}/a`, status: 308, location: `${BASE}/a/` }), true);
  assert.equal(isSlashNormalisation({ url: `${BASE}/a/`, status: 308, location: '/b' }), false);
  assert.equal(isSlashNormalisation({ url: `${BASE}/a/`, status: 308, location: 'https://other.example/a' }), false);
  assert.equal(isSlashNormalisation({ url: `${BASE}/a/`, status: 308, location: null }), false);
});

test('pattern rules', () => {
  for (const p of ['/blogs', '/blogs/', '/blogs/2/', '/blogs/page/2', '/category/x/page/2/', '/category/x/feed', '/tag/x', '/author/x/', '/feed/', '/tag/x/?a=1', '/tag', '/category/']) {
    assert.equal(matchesPattern(p), true, p);
  }
  // Category archives keep their path, so they are not redirect patterns.
  for (const p of ['/blog', '/blog/x', '/blogs/abc', '/category/x/', '/category/a/b', '/feeds', '/2026/10/03/x/', '/']) {
    assert.equal(matchesPattern(p), false, p);
  }
});

test('pattern targets', () => {
  assert.equal(patternTarget('/blogs/page/3/'), '/blog');
  assert.equal(patternTarget('/feed/'), '/blog');
  assert.equal(patternTarget('/author/kevateam/'), '/about-us');
  assert.equal(patternTarget('/category/ayurveda/page/3/'), '/category/ayurveda?page=3');
  assert.equal(patternTarget('/category/ayurveda/page/1/'), '/category/ayurveda');
  assert.equal(patternTarget('/category/ayurveda/feed/'), '/category/ayurveda');
  assert.equal(patternTarget('/tag/liver/'), TAG_TARGET);
});

test('a tag URL passes when it goes to any category page or /blog in one 301', async () => {
  const tag: RedirectCase = { path: '/tag/liver/', kind: 'pattern', expected: TAG_TARGET, priority: false };
  const ok = evaluateChain(tag, [
    { url: `${BASE}/tag/liver/`, status: 301, location: '/category/general-health' },
    { url: `${BASE}/category/general-health`, status: 200, location: null },
  ], BASE);
  assert.equal(ok.pass, true, ok.reason);
  const bad = evaluateChain(tag, [
    { url: `${BASE}/tag/liver/`, status: 301, location: '/about-us' },
    { url: `${BASE}/about-us`, status: 200, location: null },
  ], BASE);
  assert.equal(bad.pass, false);
});

test('toPath and parseUrlList accept URLs and paths, skip blanks, comments and junk', () => {
  assert.equal(toPath('https://www.example.com/2026/10/03/x/?a=1'), '/2026/10/03/x/?a=1');
  assert.equal(toPath('  /tag/x/ '), '/tag/x/');
  assert.equal(toPath('# comment'), null);
  assert.equal(toPath('not a path'), null);
  assert.deepEqual(parseUrlList('/a\n\n#x\nhttps://h.example/b/\r\n/a\n'), ['/a', '/b/']);
});

test('validateEntries: a clean file and an empty file have no problems', () => {
  assert.deepEqual(validateEntries(ENTRIES), { entries: ENTRIES, problems: [] });
  assert.deepEqual(validateEntries([]), { entries: [], problems: [] });
});

test('validateEntries reports bad shapes, hosts, slashes, duplicates and chains', () => {
  const { entries, problems } = validateEntries([
    { from: 'https://www.example.com/2026/01/01/a', to: '/blog/a' },
    { from: '/2026/01/01/b/', to: '/blog/b' },
    { from: '/2026/01/01/c', to: '/blog/c/' },
    { from: '/2026/01/01/d', to: '/blog/d' },
    { from: '/2026/01/01/d', to: '/blog/other' },
    { from: '/blog/d', to: '/blog/e' },
    { from: 5 },
  ]);
  assert.equal(entries.length, 5);
  assert.equal(problems.length, 6);
  assert.match(problems.join('\n'), /must be a path with no host/);
  assert.match(problems.join('\n'), /must not end in "\/"/);
  assert.match(problems.join('\n'), /"to" must be \/blog\/<slug>/);
  assert.match(problems.join('\n'), /duplicate "from" \/2026\/01\/01\/d with a different target/);
  assert.match(problems.join('\n'), /which is itself redirected: that is two hops/);
  assert.match(problems.join('\n'), /entry 6: must be/);
  assert.deepEqual(validateEntries({}).problems, ['redirects file is not a JSON array']);
});

test('buildCases: each mapping with and without slash, built-in patterns, nothing else', () => {
  const cases = buildCases(ENTRIES);
  const mappedCases = cases.filter((c) => c.kind === 'mapped');
  assert.deepEqual(mappedCases.map((c) => c.path), [
    '/2026/10/03/fatty-liver/',
    '/2026/10/03/fatty-liver',
    '/2025/12/17/curd-old-name/',
    '/2025/12/17/curd-old-name',
  ]);
  const patterns = cases.filter((c) => c.kind === 'pattern');
  assert.equal(patterns.every((c) => c.expected === patternTarget(c.path)), true);
  for (const p of ['/blogs/', '/blogs', '/blogs/2/', '/blogs/page/2/', '/category/ayurveda/page/2/', '/tag/ayurveda', '/author/kevateam/', '/feed/', '/feed']) {
    assert.equal(patterns.some((c) => c.path === p), true, p);
  }
  assert.equal(cases.some((c) => c.kind === 'observe'), false);
});

test('buildCases with an empty redirect file still tests the pattern rules', () => {
  const cases = buildCases([]);
  assert.equal(cases.length > 0, true);
  assert.equal(cases.every((c) => c.kind === 'pattern'), true);
});

test('buildCases: extra URLs are classified; priority paths go first in file order', () => {
  const cases = buildCases(
    ENTRIES,
    ['/2026/10/03/fatty-liver/', '/tag/liver/', '/about-us/', '/old-page?x=1'],
    ['/2025/12/17/curd-old-name/', '/not-mapped'],
  );
  assert.deepEqual(cases.slice(0, 3).map((c) => [c.path, c.kind, c.priority]), [
    ['/2025/12/17/curd-old-name/', 'mapped', true],
    ['/2025/12/17/curd-old-name', 'mapped', true],
    ['/not-mapped', 'observe', true],
  ]);
  assert.equal(cases.filter((c) => c.path === '/2026/10/03/fatty-liver/').length, 1);
  assert.deepEqual(cases.find((c) => c.path === '/tag/liver/'), { path: '/tag/liver/', kind: 'pattern', expected: TAG_TARGET, priority: false });
  assert.equal(cases.find((c) => c.path === '/about-us/')?.kind, 'observe');
  assert.equal(cases.find((c) => c.path === '/old-page?x=1')?.kind, 'observe');
});

test('summarise counts by kind and lists unmapped priority paths', () => {
  const mk = (path: string, kind: RedirectCase['kind'], pass: boolean, priority = false) => ({
    path, kind, expected: kind === 'observe' ? null : '/blog', priority, url: BASE + path, chain: [], pass, reason: '', notes: [],
  });
  const s = summarise([mk('/a', 'mapped', true, true), mk('/b', 'mapped', false, true), mk('/tag/x', 'pattern', true), mk('/c', 'observe', true, true)]);
  assert.deepEqual(s, {
    total: 4, passed: 2, failed: 1, observed: 1,
    mapped: { total: 2, failed: 1 }, pattern: { total: 1, failed: 0 }, priority: { total: 2, failed: 1 },
    unmappedPriority: ['/c'],
  });
});
