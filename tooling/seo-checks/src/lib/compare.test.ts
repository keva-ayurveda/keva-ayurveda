import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type CompareContext, type Finding, comparePages, hasFailure, pickTitleH1, sameInstant, stripSiteSuffix } from './compare';
import { type PageFacts, extractPage } from './extract';
import { findElements, parseDoc } from './html';

const fixture = (name: string): string => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

const OLD_URL = 'https://old.example/2026/10/03/my-post/';
const CTX: CompareContext = { oldUrl: OLD_URL, newOrigin: 'https://new.example', newPath: '/blog/my-post' };

const LD = (extra: Record<string, unknown> = {}, date = '2026-10-03T15:52:21+00:00'): string =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: 'My Post', datePublished: date, author: { '@id': '#p' }, ...extra },
      { '@type': 'WebPage' },
      { '@type': 'Person', '@id': '#p', name: 'KevaTeam' },
    ],
  });

const BODY = '<h2>One</h2><p>Alpha beta gamma delta epsilon zeta eta theta iota kappa.</p><h3>Two</h3><table><tr><td>x</td></tr></table><img src="/a.png" alt="A">';

function oldHtml(o: { body?: string; ld?: string; head?: string } = {}): string {
  return `<html><head><title>My Post - Site</title>
    <meta name="robots" content="index, follow">
    <link rel="canonical" href="${OLD_URL}">
    <meta property="og:title" content="My Post - Site"><meta property="og:description" content="Desc"><meta property="og:type" content="article">
    <meta property="article:published_time" content="2026-10-03T15:52:21+00:00">${o.head ?? ''}
    <script type="application/ld+json">${o.ld ?? LD()}</script></head>
    <body><h1>My Post</h1><div class="entry-content">${o.body ?? BODY}</div><article><h3>Related</h3></article></body></html>`;
}

function newHtml(o: { body?: string; ld?: string; head?: string; canonical?: string; h1?: string; robots?: string; title?: string } = {}): string {
  return `<html><head><title>${o.title ?? 'My Post - Site'}</title>
    <meta name="robots" content="${o.robots ?? 'index, follow'}">
    <link rel="canonical" href="${o.canonical ?? 'https://new.example/blog/my-post'}">
    <meta property="og:title" content="My Post - Site"><meta property="og:description" content="Desc"><meta property="og:type" content="article">
    <meta property="article:published_time" content="2026-10-03T15:52:21.000Z">${o.head ?? ''}
    <script type="application/ld+json">${o.ld ?? LD({}, '2026-10-03T15:52:21.000Z')}</script></head>
    <body><main><article>${o.h1 ?? '<h1>My Post</h1>'}<time>3 Oct 2026</time><div data-blog-body>${o.body ?? BODY}</div></article><aside><h2>Related posts</h2></aside></main></body></html>`;
}

const run = (o: string, n: string, ctx: CompareContext = CTX): Finding[] => comparePages(extractPage(o), extractPage(n), ctx);
const fails = (f: Finding[]): string[] => f.filter((x) => x.severity === 'fail').map((x) => x.field);

test('matching pages: only the canonical is reported, as an expected change', () => {
  const f = run(oldHtml(), newHtml());
  assert.deepEqual(fails(f), []);
  assert.equal(hasFailure(f), false);
  assert.deepEqual(f.map((x) => [x.field, x.severity]), [['canonical', 'expected']]);
  assert.equal(f[0]?.old, OLD_URL);
  assert.equal(f[0]?.new, 'https://new.example/blog/my-post');
});

test('title must match exactly', () => {
  const f = run(oldHtml(), newHtml({ title: 'My Post | Site' }));
  assert.deepEqual(fails(f), ['title']);
  assert.deepEqual([f.find((x) => x.field === 'title')?.old, f.find((x) => x.field === 'title')?.new], ['My Post - Site', 'My Post | Site']);
});

test('meta description: absent on both passes; added, removed or changed fails', () => {
  const d = (s: string): string => `<meta name="description" content="${s}">`;
  assert.deepEqual(fails(run(oldHtml({ head: d('Same') }), newHtml({ head: d('Same') }))), []);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ head: d('New one') }))), ['meta.description']);
  assert.deepEqual(fails(run(oldHtml({ head: d('Old one') }), newHtml())), ['meta.description']);
  assert.deepEqual(fails(run(oldHtml({ head: d('Old one') }), newHtml({ head: d('Old one.') }))), ['meta.description']);
});

test('robots: noindex on the new page fails, in the meta or the X-Robots-Tag header', () => {
  assert.deepEqual(fails(run(oldHtml(), newHtml({ robots: 'noindex, follow' }))), ['robots']);
  assert.deepEqual(fails(run(oldHtml(), newHtml(), { ...CTX, newRobotsHeader: 'NoIndex' })), ['robots']);
  const other = run(oldHtml(), newHtml({ robots: 'index, follow, max-image-preview:large' }));
  assert.deepEqual(fails(other), []);
  assert.equal(other.some((x) => x.field === 'robots' && x.severity === 'info'), true);
});

test('canonical: anything but <new origin>/blog/<slug> fails', () => {
  for (const canonical of [OLD_URL, 'https://new.example/blog/my-post/', 'https://www.other.example/blog/my-post', '/blog/my-post', '']) {
    assert.deepEqual(fails(run(oldHtml(), newHtml({ canonical }))), ['canonical'], canonical);
  }
  // a redirect target that is not /blog/<slug> fails even if the page's canonical agrees with it
  const f = run(oldHtml(), newHtml({ canonical: 'https://new.example/2026/10/03/my-post/' }), { ...CTX, newPath: '/2026/10/03/my-post/' });
  assert.deepEqual(fails(f), ['canonical']);
});

test('canonical: an old canonical that is not the old URL is a note', () => {
  const f = run(oldHtml(), newHtml(), { ...CTX, oldUrl: 'https://old.example/somewhere-else/' });
  assert.deepEqual(fails(f), []);
  assert.equal(f.some((x) => x.field === 'canonical' && x.severity === 'info'), true);
});

test('h1: the new page needs exactly one, equal to the old title', () => {
  assert.deepEqual(fails(run(oldHtml(), newHtml({ h1: '<h1>My Post</h1><h1>Again</h1>' }))), ['h1']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ h1: '<p>My Post</p>' }))), ['h1']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ h1: '<h1>My Post!</h1>' }))), ['h1']);
});

test('h1 typed inside an old body: an h2 on the new page is an expected change; kept as h1 it fails', () => {
  const oldBody = '<h1>Why it matters</h1><p>Alpha beta gamma delta epsilon zeta eta theta iota kappa.</p><h3>Two</h3>';
  const demoted = run(oldHtml({ body: oldBody }), newHtml({ body: oldBody.replace(/h1>/g, 'h2>') }));
  assert.deepEqual(fails(demoted), []);
  assert.equal(demoted.some((x) => x.field === 'body.outline' && x.severity === 'expected'), true);

  const kept = run(oldHtml({ body: oldBody }), newHtml({ body: oldBody }));
  assert.deepEqual(fails(kept), ['h1']);
});

test('pickTitleH1: the one equal to the headline / og:title / <title>, else the only one outside the body', () => {
  const two = extractPage(oldHtml({ body: '<h1>Section</h1><p>text</p>' }));
  assert.deepEqual(pickTitleH1(two), { text: 'My Post', how: 'matched-title' });

  const noMatch = extractPage(oldHtml({ body: '<h1>Section</h1>' }).replace('<h1>My Post</h1>', '<h1>Different</h1>'));
  assert.deepEqual(pickTitleH1(noMatch), { text: 'Different', how: 'only-h1-outside-body' });

  const ambiguous = extractPage(oldHtml().replace('<h1>My Post</h1>', '<h1>Different</h1><h1>Other</h1>'));
  assert.deepEqual(pickTitleH1(ambiguous), { text: null, how: 'ambiguous' });
  const f = comparePages(ambiguous, extractPage(newHtml({ h1: '<h1>Other</h1>' })), CTX);
  assert.deepEqual(fails(f), []);
  assert.equal(f.some((x) => x.field === 'h1' && x.severity === 'info' && /cannot tell/.test(x.message)), true);

  assert.deepEqual(pickTitleH1({ ...two, h1: [] } as PageFacts), { text: null, how: 'none' });
});

test('stripSiteSuffix', () => {
  assert.equal(stripSiteSuffix('A: B’s Guide - Keva Ayurveda'), 'A: B’s Guide');
  assert.equal(stripSiteSuffix('Title | Site'), 'Title');
  assert.equal(stripSiteSuffix('Kapha-Pitta balance'), 'Kapha-Pitta balance');
});

test('outline: missing, reworded, reordered or re-levelled headings fail', () => {
  assert.equal(fails(run(oldHtml(), newHtml({ body: BODY.replace('<h3>Two</h3>', '') }))).includes('body.outline'), true);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ body: BODY.replace('<h3>Two</h3>', '<h3>Too</h3>') }))), ['body.outline']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ body: BODY.replace('<h3>Two</h3>', '<h2>Two</h2>') }))), ['body.outline']);
  const f = run(oldHtml(), newHtml({ body: BODY.replace('<h3>Two</h3>', '<h3>Too</h3>') })).find((x) => x.field === 'body.outline');
  assert.deepEqual([f?.old, f?.new], ['h3 Two', 'h3 Too']);
});

test('word count: within 2% passes, beyond fails', () => {
  const words = (n: number): string => `<p>${Array.from({ length: n }, (_, i) => `w${i}`).join(' ')}</p>`;
  assert.deepEqual(fails(run(oldHtml({ body: words(100) }), newHtml({ body: words(102) }))), []);
  assert.deepEqual(fails(run(oldHtml({ body: words(100) }), newHtml({ body: words(98) }))), []);
  assert.deepEqual(fails(run(oldHtml({ body: words(100) }), newHtml({ body: words(103) }))), ['body.wordCount']);
  assert.deepEqual(fails(run(oldHtml({ body: words(100) }), newHtml({ body: words(90) }))), ['body.wordCount']);
});

test('tables and images: counts must match; alt text may not be lost', () => {
  assert.deepEqual(fails(run(oldHtml(), newHtml({ body: BODY.replace(/<table>.*<\/table>/, '<p>x</p>') }))), ['body.tables']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ body: BODY.replace(/<img[^>]*>/, '') }))), ['body.images']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ body: BODY.replace('alt="A"', 'alt=""') }))), ['body.images.alt']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ body: BODY.replace(' alt="A"', '') }))), ['body.images.alt']);
  // an image with no alt on the old page does not need one on the new page; a re-hosted src is fine
  const noAlt = BODY.replace(' alt="A"', '');
  assert.deepEqual(fails(run(oldHtml({ body: noAlt }), newHtml({ body: noAlt.replace('/a.png', 'https://cdn.example/a.webp') }))), []);
});

test('body container missing on the new page fails; a fallback container is noted', () => {
  const noBody = newHtml().replace('<main><article>', '<div><section>').replace('</article>', '</section>').replace('</main>', '</div>').replace(' data-blog-body', '');
  assert.deepEqual(fails(run(oldHtml(), noBody)), ['body']);

  const fallback = run(oldHtml(), newHtml().replace(' data-blog-body', ''));
  assert.equal(fallback.some((x) => x.field === 'body' && x.severity === 'info' && /used article \(largest\) instead, which may also hold/.test(x.message)), true);
  // the <article> also holds the title h1 and the date, so outline and count drift: the reason to add data-blog-body
  assert.deepEqual(fails(fallback), ['body.outline', 'body.wordCount']);
});

test('open graph and published time', () => {
  const swap = (from: string, to: string): Finding[] => run(oldHtml(), newHtml().replace(from, to));
  assert.deepEqual(fails(swap('content="My Post - Site"><meta property="og:description"', 'content="My Post"><meta property="og:description"')), ['og:title']);
  assert.deepEqual(fails(swap('content="Desc"', 'content="Desc."')), ['og:description']);
  assert.deepEqual(fails(swap('content="article"', 'content="website"')), ['og:type']);
  assert.deepEqual(fails(swap('content="2026-10-03T15:52:21.000Z"', 'content="2026-10-03T15:52:22.000Z"')), ['article:published_time']);
  assert.deepEqual(fails(swap('<meta property="article:published_time" content="2026-10-03T15:52:21.000Z">', '')), ['article:published_time']);
  // same moment written with another offset
  assert.deepEqual(fails(swap('content="2026-10-03T15:52:21.000Z"', 'content="2026-10-03T21:22:21+05:30"')), []);
});

test('sameInstant', () => {
  assert.equal(sameInstant('2026-10-03T15:52:21+00:00', '2026-10-03T15:52:21.000Z'), true);
  assert.equal(sameInstant('2026-10-03T15:52:21+00:00', '2026-10-03T15:52:21+05:30'), false);
  assert.equal(sameInstant('not a date', 'not a date'), true);
  assert.equal(sameInstant('not a date', 'also not'), false);
});

test('JSON-LD types: a missing type fails, an added type is a note', () => {
  const missing = run(oldHtml(), newHtml({ ld: JSON.stringify({ '@type': 'Article', headline: 'My Post', datePublished: '2026-10-03T15:52:21Z', author: { '@type': 'Person', name: 'KevaTeam' } }) }));
  assert.deepEqual(fails(missing), ['jsonld.types']);
  // the Person written inline inside the Article still counts
  assert.match(missing.find((x) => x.field === 'jsonld.types')?.message ?? '', /missing on the new page: WebPage$/);

  const added = run(oldHtml(), newHtml({ head: '<script type="application/ld+json">{"@type":"FAQPage"}</script>' }));
  assert.deepEqual(fails(added), []);
  assert.equal(added.some((x) => x.field === 'jsonld.types' && x.severity === 'info'), true);
});

test('JSON-LD Article: headline, date, author', () => {
  const ld = (patch: Record<string, unknown>): string => LD(patch, '2026-10-03T15:52:21.000Z');
  assert.deepEqual(fails(run(oldHtml(), newHtml({ ld: ld({ headline: 'My Post - Site' }) }))), ['jsonld.article.headline']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ ld: ld({ datePublished: '2026-10-04T00:00:00.000Z' }) }))), ['jsonld.article.datePublished']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ ld: ld({ author: { '@type': 'Person', name: 'Keva Team' } }) }))), ['jsonld.article.author']);
  assert.deepEqual(fails(run(oldHtml(), newHtml({ ld: '{ broken' }))).includes('jsonld'), true);
});

test('JSON-LD keywords and articleSection: same list in the same order; absent on both is fine', () => {
  const o = (patch: Record<string, unknown>): string => oldHtml({ ld: LD(patch) });
  const n = (patch: Record<string, unknown>): string => newHtml({ ld: LD(patch, '2026-10-03T15:52:21.000Z') });
  assert.deepEqual(fails(run(o({ keywords: ['a', 'b'], articleSection: ['X', 'Y'] }), n({ keywords: ['a', 'b'], articleSection: ['X', 'Y'] }))), []);
  assert.deepEqual(fails(run(o({ keywords: ['a', 'b'] }), n({ keywords: ['b', 'a'] }))), ['jsonld.article.keywords']);
  assert.deepEqual(fails(run(o({ keywords: ['a', 'b'] }), n({}))), ['jsonld.article.keywords']);
  assert.deepEqual(fails(run(o({}), n({ keywords: [] }))), ['jsonld.article.keywords']);
  assert.deepEqual(fails(run(o({}), n({ articleSection: ['Uncategorized'] }))), ['jsonld.article.articleSection']);
  assert.deepEqual(fails(run(o({ articleSection: ['X', 'Y'] }), n({ articleSection: ['X'] }))), ['jsonld.article.articleSection']);
  const f = run(o({ keywords: ['a', 'b'] }), n({})).find((x) => x.field === 'jsonld.article.keywords');
  assert.deepEqual([f?.old, f?.new], ['["a","b"]', '(absent)']);
});

/** Rebuilds a real WordPress post the way the new template is meant to: same head values, new canonical, one h1. */
function rebuild(wp: string, newPath: string): string {
  const doc = parseDoc(wp);
  const bodyInner = findElements(doc, 'div', (a) => (a['class'] ?? '').includes('elementor-widget-theme-post-content'))[0]!.inner;
  const head = findElements(doc, 'head')[0]!.inner.replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="https://new.example${newPath}"/>`);
  const title = findElements(doc, 'h1')[0]!.inner;
  const body = bodyInner.replace(/<h1\b/g, '<h2').replace(/<\/h1>/g, '</h2>').replace(/ class="[^"]*"/g, '');
  return `<!DOCTYPE html><html><head>${head}</head><body><main><article><h1>${title}</h1><div data-blog-body>${body}</div></article></main></body></html>`;
}

test('real WordPress fixtures against a faithful rebuild: no failures', () => {
  for (const [name, slug] of [
    ['wp-food-combinations.html', 'these-ayurvedic-wrong-food-combinations-could-harm-your-digestion'],
    ['wp-fatty-liver.html', 'ayurvedic-remedy-for-fatty-liver-reversal-a-doctors-guide'],
  ] as const) {
    const wp = fixture(name);
    const oldPage = extractPage(wp);
    const f = comparePages(oldPage, extractPage(rebuild(wp, `/blog/${slug}`)), {
      oldUrl: oldPage.canonical ?? '',
      newOrigin: 'https://new.example',
      newPath: `/blog/${slug}`,
    });
    assert.deepEqual(f.filter((x) => x.severity === 'fail'), [], name);
    assert.equal(f.some((x) => x.field === 'canonical' && x.severity === 'expected'), true);
  }
});

test('real WordPress fixture compared with itself: fails on the canonical and on the six h1s in the body', () => {
  const p = extractPage(fixture('wp-food-combinations.html'));
  const f = comparePages(p, p, { oldUrl: p.canonical ?? '', newOrigin: 'https://www.kevaayurveda.com', newPath: '/blog/x' });
  assert.deepEqual(fails(f), ['canonical', 'h1']);
});
