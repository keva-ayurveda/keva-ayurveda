import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { extractBody, extractJsonLd, extractPage, findBody, flattenJsonLd } from './extract';
import { parseDoc } from './html';

const fixture = (name: string): string => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

const page = (head: string, body: string): string => `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`;

test('title: entity-decoded, whitespace collapsed; an svg <title> is not the page title', () => {
  const p = extractPage(page('<title>\n  Doctor&#8217;s   Guide &amp; More - Site </title>', '<svg><title>Logo</title></svg>'));
  assert.equal(p.title, 'Doctor’s Guide & More - Site');
  assert.equal(p.titleCount, 1);
  assert.equal(extractPage(page('', '<svg><title>Logo</title></svg>')).title, null);
});

test('title and meta are found in the body too (streamed metadata)', () => {
  const p = extractPage(page('', '<div hidden><title>T</title><meta name="description" content="D"></div>'));
  assert.equal(p.title, 'T');
  assert.equal(p.metaDescription, 'D');
});

test('meta description: either quote style and attribute order; absent is null; empty is ""', () => {
  assert.equal(extractPage(page(`<meta content='A &quot;b&quot;  c' name="Description">`, '')).metaDescription, 'A "b" c');
  assert.equal(extractPage(page('<meta name="description" content="">', '')).metaDescription, '');
  assert.equal(extractPage(page('<meta property="og:description" content="x">', '')).metaDescription, null);
});

test('robots: directives from robots and googlebot metas, lower-cased', () => {
  const p = extractPage(page(`<meta name='robots' content='Index, Follow, max-snippet:-1'><meta name="googlebot" content="NOINDEX">`, ''));
  assert.deepEqual(p.robots, ['index', 'follow', 'max-snippet:-1', 'noindex']);
  assert.deepEqual(extractPage(page('', '')).robots, []);
});

test('canonical: rel may hold several tokens; alternates are ignored; duplicates are counted', () => {
  const p = extractPage(page('<link rel="alternate" href="/feed"><link href="https://x.example/blog/a" rel="Canonical"><link rel="canonical" href="/other">', ''));
  assert.equal(p.canonical, 'https://x.example/blog/a');
  assert.equal(p.canonicalCount, 2);
  assert.equal(extractPage(page('', '')).canonical, null);
});

test('open graph and article:published_time', () => {
  const p = extractPage(page(
    '<meta property="og:title" content="T &#8211; S"><meta property="og:description" content="D [&hellip;]"><meta property="og:type" content="article"><meta property="article:published_time" content="2026-10-03T15:52:21+00:00">',
    '',
  ));
  assert.deepEqual(p.og, { title: 'T – S', description: 'D […]', type: 'article', publishedTime: '2026-10-03T15:52:21+00:00' });
});

test('h1: text without tags, flagged when inside the body; noscript and template copies are ignored', () => {
  const p = extractPage(page('', '<h1 class="t">Post <em>title</em></h1><div data-blog-body><h1><strong>🌿 Inner</strong></h1></div><noscript><h1>no</h1></noscript><template><h1>no</h1></template>'));
  assert.deepEqual(p.h1, [{ text: 'Post title', inBody: false }, { text: '🌿 Inner', inBody: true }]);
});

test('body container: priority order of the selectors', () => {
  const sel = (html: string): string | null => findBody(parseDoc(html))?.selector ?? null;
  const all = '<main><article>a</article><div class="wp-block-post-content">b</div><div class="entry-content">c</div><div class="x elementor-widget-theme-post-content">d</div><section data-blog-body>e</section></main>';
  assert.equal(sel(all), '[data-blog-body]');
  assert.equal(sel(all.replace(' data-blog-body', '')), '.elementor-widget-theme-post-content');
  assert.equal(sel('<main><article>a</article><div class="wp-block-post-content">b</div><div class="entry-content">c</div></main>'), '.entry-content');
  assert.equal(sel('<main><article>a</article><div class="wp-block-post-content">b</div></main>'), '.wp-block-post-content');
  assert.equal(sel('<main><article>a</article></main>'), 'article (largest)');
  assert.equal(sel('<main><p>a</p></main>'), 'main');
  assert.equal(sel('<div><p>a</p></div>'), null);
});

test('body container: among several <article>s the one with the most words wins', () => {
  const found = findBody(parseDoc('<article>card one</article><article><p>the real long post body here</p></article><article>card</article>'));
  assert.equal(found?.element.inner, '<p>the real long post body here</p>');
});

test('extractBody: outline in document order, words, tables, images', () => {
  const b = extractBody(
    `<h2>First &amp; <a href="#">foremost</a></h2><p>One two <strong>thr</strong>ee.</p>
     <h3>Sub</h3><table><tr><td>cell text</td></tr></table><h4>ignored level</h4>
     <h1>Body h1</h1><img src="a.png" alt=" A  pic "><img src="b.png" alt=""><img data-src="c.png">
     <noscript><img src="dup.png" alt="dup"><h2>dup</h2></noscript><script>var h2 = "<h2>no</h2>";</script>`,
    '[data-blog-body]',
  );
  assert.deepEqual(b.outline, [{ level: 2, text: 'First & foremost' }, { level: 3, text: 'Sub' }, { level: 1, text: 'Body h1' }]);
  assert.equal(b.wordCount, 12);
  assert.equal(b.tables, 1);
  assert.deepEqual(b.images, [{ src: 'a.png', alt: 'A pic' }, { src: 'b.png', alt: '' }, { src: 'c.png', alt: null }]);
  assert.equal(b.selector, '[data-blog-body]');
});

test('page with no body container', () => {
  const p = extractPage(page('', '<div><h1>T</h1><p>text</p></div>'));
  assert.equal(p.body.selector, null);
  assert.equal(p.body.wordCount, 0);
});

test('flattenJsonLd: arrays, @graph, and plain nodes', () => {
  assert.deepEqual(flattenJsonLd({ '@context': 'x', '@graph': [{ '@type': 'A' }, { '@type': 'B' }] }).map((n) => n['@type']), ['A', 'B']);
  assert.deepEqual(flattenJsonLd([{ '@type': 'A' }, { '@graph': [{ '@type': 'B' }] }]).map((n) => n['@type']), ['A', 'B']);
  assert.deepEqual(flattenJsonLd('nope'), []);
});

test('extractJsonLd: types across blocks, Article fields, author resolved by @id', () => {
  const ld = extractJsonLd([
    JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Article', headline: 'Doctor&#8217;s  Guide', datePublished: '2026-10-03T15:52:21+00:00', author: { '@id': '#p' }, keywords: ['b', 'a'], articleSection: 'Health' },
        { '@type': ['Person', 'Thing'], '@id': '#p', name: 'KevaTeam' },
      ],
    }),
    JSON.stringify({ '@type': 'BreadcrumbList' }),
  ]);
  assert.deepEqual(ld.types, ['Article', 'BreadcrumbList', 'Person', 'Thing']);
  assert.deepEqual(ld.allTypes, ld.types);
  assert.deepEqual(ld.article, {
    type: 'Article',
    headline: 'Doctor’s Guide',
    datePublished: '2026-10-03T15:52:21+00:00',
    authorNames: ['KevaTeam'],
    keywords: ['b', 'a'],
    articleSection: ['Health'],
  });
  assert.equal(ld.blocks, 2);
});

test('extractJsonLd: BlogPosting counts as the article; inline author; absent lists are null', () => {
  const ld = extractJsonLd([JSON.stringify({ '@type': 'BlogPosting', headline: 'H', author: [{ '@type': 'Person', name: 'A' }, 'B'] })]);
  assert.equal(ld.article?.type, 'BlogPosting');
  assert.deepEqual(ld.types, ['BlogPosting']);
  assert.deepEqual(ld.allTypes, ['BlogPosting', 'Person']);
  assert.deepEqual(ld.article?.authorNames, ['A', 'B']);
  assert.equal(ld.article?.keywords, null);
  assert.equal(ld.article?.articleSection, null);
  assert.equal(ld.article?.datePublished, null);
});

test('extractJsonLd: an invalid block is reported and the others still count', () => {
  const ld = extractJsonLd(['{ not json', JSON.stringify({ '@type': 'WebPage' })]);
  assert.equal(ld.errors.length, 1);
  assert.match(ld.errors[0]!, /^block 1: /);
  assert.deepEqual(ld.types, ['WebPage']);
  assert.equal(ld.article, null);
});

test('extractPage reads JSON-LD script blocks and ignores other scripts', () => {
  const p = extractPage(page(
    `<script type="application/ld+json" class="yoast-schema-graph">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"</h1> tricky"}]}</script><script>var x = {"@type":"Nope"};</script>`,
    '',
  ));
  assert.deepEqual(p.jsonLd.types, ['WebPage']);
  assert.equal(p.jsonLd.blocks, 1);
});

test('real WordPress post with tags and categories (trimmed fixture)', () => {
  const p = extractPage(fixture('wp-food-combinations.html'));
  assert.equal(p.title, 'These Ayurvedic Wrong Food Combinations Could Harm Your Digestion - Keva Ayurveda');
  assert.equal(p.metaDescription, null); // the live site sends no meta description
  assert.deepEqual(p.robots, ['index', 'follow', 'max-image-preview:large', 'max-snippet:-1', 'max-video-preview:-1']);
  assert.equal(p.canonical, 'https://www.kevaayurveda.com/2025/12/23/these-ayurvedic-wrong-food-combinations-could-harm-your-digestion/');
  assert.equal(p.h1.length, 7); // the theme's title plus six h1s typed into the post
  assert.deepEqual(p.h1.filter((h) => !h.inBody), [{ text: 'These Ayurvedic Wrong Food Combinations Could Harm Your Digestion', inBody: false }]);
  assert.equal(p.body.selector, '.elementor-widget-theme-post-content');
  assert.equal(p.body.outline.length, 13);
  assert.deepEqual(p.body.outline.slice(0, 3), [
    { level: 1, text: '🌿 Why Food Combinations Matter in Ayurveda' },
    { level: 1, text: '🌿 Top Wrong Food Combinations to Avoid According to Ayurveda' },
    { level: 3, text: '1️⃣ Milk + Fish' },
  ]);
  assert.equal(p.body.wordCount, 738);
  assert.equal(p.body.tables, 0);
  assert.equal(p.body.images.length, 0); // the related-post card image is outside the body
  assert.equal(p.og.type, 'article');
  assert.equal(p.og.title, p.title);
  assert.match(p.og.description ?? '', /^Keva Ayurveda \| Trusted Ayurveda Clinic in Bangalore .* \[…\]$/);
  assert.equal(p.og.publishedTime, '2025-12-23T10:37:41+00:00');
  assert.deepEqual(p.jsonLd.types, ['Article', 'BreadcrumbList', 'ImageObject', 'Organization', 'Person', 'WebPage', 'WebSite']);
  assert.deepEqual(p.jsonLd.article, {
    type: 'Article',
    headline: 'These Ayurvedic Wrong Food Combinations Could Harm Your Digestion',
    datePublished: '2025-12-23T10:37:41+00:00',
    authorNames: ['KevaTeam'],
    keywords: ['Agni digestion tips', 'Ayurvedic food combinations', 'Kapha-Pitta-Vata balance'],
    articleSection: ['Ayurveda Recipes', 'Best Ayurveda Clinic', 'General Health'],
  });
});

test('real WordPress post with no tags and only "Uncategorized" (trimmed fixture)', () => {
  const p = extractPage(fixture('wp-fatty-liver.html'));
  assert.equal(p.title, 'Ayurvedic Remedy for Fatty Liver Reversal: A Doctor’s Guide - Keva Ayurveda');
  assert.deepEqual(p.h1, [{ text: 'Ayurvedic Remedy for Fatty Liver Reversal: A Doctor’s Guide', inBody: false }]);
  assert.equal(p.body.outline.length, 20);
  assert.equal(p.body.outline.filter((h) => h.level === 2).length, 13);
  assert.equal(p.body.outline[0]?.text, 'TL;DR / Quick Answer');
  assert.equal(p.body.tables, 4);
  assert.equal(p.body.wordCount, 2191);
  assert.equal(p.jsonLd.article?.headline, 'Ayurvedic Remedy for Fatty Liver Reversal: A Doctor’s Guide');
  assert.equal(p.jsonLd.article?.keywords, null);
  assert.equal(p.jsonLd.article?.articleSection, null);
  assert.deepEqual(p.jsonLd.article?.authorNames, ['KevaTeam']);
});
