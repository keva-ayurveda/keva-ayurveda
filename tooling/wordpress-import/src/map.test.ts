import { test } from 'node:test';
import assert from 'node:assert/strict';
import { post, snapshot } from './fixtures';
import { decodePath, keepInlineGaps, legacyPathOf, lostElements, mapSnapshot, mapTerms, orderTerms, readingMinutes, rewriteLinks, siteHosts, type LinkContext } from './map';

test('terms: only those with posts, same slug, entities decoded', () => {
  const s = snapshot([]);
  assert.deepEqual(mapTerms(s.categories), [
    { slug: 'uncategorized', name: 'Uncategorized', wpId: 1 },
    { slug: 'recipes', name: 'Recipes', wpId: 10 },
    { slug: 'costs-insurance', name: 'Costs & Insurance', wpId: 24 },
  ]);
  assert.deepEqual(mapTerms(s.tags).map((t) => t.name), ['Liver', 'Migraines & Headaches']);
});

test('paths are decoded and lose the trailing slash', () => {
  assert.equal(legacyPathOf('https://www.example.com/2026/10/03/my-post/'), '/2026/10/03/my-post');
  assert.equal(decodePath('/2026/01/02/%f0%9f%8c%bf-herbs/'), '/2026/01/02/🌿-herbs');
  assert.equal(decodePath('/a/%E0%A4%A/'), '/a/%E0%A4%A'); // malformed escape is kept as written
  assert.equal(decodePath('/'), '/');
});

test('term order follows Yoast, then the remaining WordPress terms; Uncategorized is still linked', () => {
  const s = snapshot([]);
  const byId = new Map(s.categories.map((t) => [t.id, t]));
  // WordPress order: uncategorized, recipes, costs. Yoast: costs first, recipes second, no Uncategorized.
  assert.deepEqual(orderTerms([1, 10, 24], byId, ['Costs &amp; Insurance', 'Recipes']), {
    slugs: ['costs-insurance', 'recipes', 'uncategorized'],
    unmatched: [],
  });
  assert.deepEqual(orderTerms([1, 10], byId, null).slugs, ['uncategorized', 'recipes']);
  assert.deepEqual(orderTerms([10], byId, ['Recipes', 'Gone']), { slugs: ['recipes'], unmatched: ['Gone'] });
});

test('post → row', () => {
  const s = snapshot([
    post({
      id: 42,
      slug: 'fatty-liver',
      featuredMedia: 500,
      categories: [1, 10, 24],
      tags: [100, 101],
      contentRendered:
        '<h1 class="x">Heading</h1><p class="wp-block-paragraph">One two three</p><script type="application/ld+json">{"a":1}</script><iframe src="https://x.example/v"></iframe>',
      yoast: {
        title: 'Fatty Liver: A Doctor&#8217;s Guide - Example',
        description: 'Liver &amp; diet',
        ogImage: null,
        articleSection: ['Costs &amp; Insurance', 'Recipes'],
        keywords: ['Migraines &amp; Headaches', 'Liver'],
      },
    }),
  ]);
  const { posts, notes } = mapSnapshot(s);
  const row = posts[0]!;
  assert.equal(row.sourceId, '42');
  assert.equal(row.slug, 'fatty-liver');
  assert.equal(row.title, 'A Doctor’s Guide');
  assert.equal(row.body, '<h2>Heading</h2><p>One two three</p>');
  assert.equal(row.excerpt, 'Short & sweet […]');
  assert.equal(row.seoTitle, 'Fatty Liver: A Doctor’s Guide - Example');
  assert.equal(row.seoDescription, 'Liver & diet');
  assert.equal(row.publishedAt, '2026-10-03T01:00:00.000Z');
  assert.equal(row.modifiedAt, '2026-10-04T02:00:00.000Z');
  assert.equal(row.legacyPath, '/2026/10/03/fatty-liver');
  assert.equal(row.coverImage, 'https://www.example.com/wp-content/uploads/2026/10/cover.png');
  assert.equal(row.coverAlt, 'Cover alt');
  assert.equal(row.readingMinutes, 1);
  assert.deepEqual(row.categorySlugs, ['costs-insurance', 'recipes', 'uncategorized']);
  assert.deepEqual(row.tagSlugs, ['migraines-headaches', 'liver']);

  const n = notes[0]!;
  assert.deepEqual(n.lostElements, { h1: 1, script: 1, iframe: 1 });
  assert.equal(n.h1Count, 1);
  assert.equal(n.wordsBefore, n.wordsAfter);
});

test('post without Yoast description, tags or featured image', () => {
  const { posts } = mapSnapshot(snapshot([post({ id: 1, slug: 'plain' })]));
  const row = posts[0]!;
  assert.equal(row.seoDescription, null);
  assert.equal(row.coverImage, null);
  assert.equal(row.coverAlt, null);
  assert.deepEqual(row.tagSlugs, []);
  assert.deepEqual(row.categorySlugs, ['uncategorized']);
});

test('a featured image the API hides falls back to og:image', () => {
  const og = 'https://www.example.com/wp-content/uploads/2026/02/x-1024x799.png';
  const { posts } = mapSnapshot(snapshot([post({ id: 1, slug: 'p', featuredMedia: 999, yoast: { title: 't', description: null, ogImage: og, articleSection: null, keywords: null } })]));
  assert.equal(posts[0]!.coverImage, og);
  assert.equal(posts[0]!.coverAlt, null);
});

test('reading time is about 200 words a minute, at least 1', () => {
  assert.equal(readingMinutes(0), 1);
  assert.equal(readingMinutes(200), 1);
  assert.equal(readingMinutes(201), 2);
  assert.equal(readingMinutes(1000), 5);
});

const ctx: LinkContext = {
  primaryHost: 'www.example.com',
  hosts: siteHosts('https://www.example.com/'),
  slugByOldPath: new Map([
    ['/2026/10/03/fatty-liver', 'fatty-liver'],
    ['/2025/12/17/old-name', 'new-name'],
  ]),
};

test('internal links are rewritten; everything else is left alone', () => {
  const html = [
    '<a href="https://www.example.com/2026/10/03/fatty-liver/">abs</a>',
    '<a href="http://example.com/2026/10/03/fatty-liver#faq">bare host + hash</a>',
    '<a href="/2026/10/03/fatty-liver/">relative</a>',
    '<a href="/2025/12/17/old-name/">renamed</a>',
    '<a href="https://www.example.com/category/recipes/">cat</a>',
    '<a href="/tag/liver/">tag</a>',
    '<a href="/author/team/">author</a>',
    '<a href="http://example.com/blogs">list</a>',
    '<a href="https://www.example.com/2020/01/01/gone/">unknown</a>',
    '<a href="https://www.example.com/contact-us/">page</a>',
    '<a href="https://other.example/2026/10/03/fatty-liver/">other site</a>',
    '<a href="#faq">anchor</a>',
    '<a href="tel:+911234567890">tel</a>',
  ].join('');
  const r = rewriteLinks(html, ctx);
  assert.equal(
    r.html,
    [
      '<a href="/blog/fatty-liver">abs</a>',
      '<a href="/blog/fatty-liver#faq">bare host + hash</a>',
      '<a href="/blog/fatty-liver">relative</a>',
      '<a href="/blog/new-name">renamed</a>',
      '<a href="/blog">cat</a>',
      '<a href="/blog">tag</a>',
      '<a href="/blog">author</a>',
      '<a href="/blog">list</a>',
      '<a href="https://www.example.com/2020/01/01/gone/">unknown</a>',
      '<a href="https://www.example.com/contact-us/">page</a>',
      '<a href="https://other.example/2026/10/03/fatty-liver/">other site</a>',
      '<a href="#faq">anchor</a>',
      '<a href="tel:+911234567890">tel</a>',
    ].join(''),
  );
  assert.equal(r.rewritten, 8);
  assert.deepEqual(r.unknownPostLinks, ['/2020/01/01/gone']);
});

test('links between posts in one snapshot are rewritten, and odd links are noted', () => {
  const s = snapshot([
    post({ id: 1, slug: 'a', contentRendered: '<p><a href="https://www.example.com/2026/10/03/b/">b</a> <a href="#toc">toc</a> <a href="https://www.google.com/search?q=https://www.example.com">x</a></p>' }),
    post({ id: 2, slug: 'b' }),
  ]);
  const { posts, notes } = mapSnapshot(s);
  assert.match(posts[0]!.body, /href="\/blog\/b"/);
  assert.deepEqual(notes[0]!.brokenAnchors, ['#toc']);
  assert.equal(notes[0]!.oddLinks.length, 1);
  assert.equal(notes[0]!.rewrittenLinks, 1);
});

test('lostElements counts only tags that became fewer', () => {
  assert.deepEqual(lostElements('<p>a</p><!-- <script> --><section><p>b</p></section>', '<p>a</p><p>b</p>'), { section: 1 });
});

test('two posts with one slug are refused', () => {
  assert.throws(() => mapSnapshot(snapshot([post({ id: 1, slug: 'a' }), post({ id: 2, slug: 'a' })])), /share the slug/);
});

test('whitespace-only inline elements keep their gap, so words do not run together', () => {
  assert.equal(keepInlineGaps('visit<strong> </strong>www.example.com'), 'visit www.example.com');
  assert.equal(keepInlineGaps('balance<em><br></em>Secondary'), 'balance<br>Secondary');
  assert.equal(keepInlineGaps('a<span class="x">&nbsp;</span>b'), 'a b');
  assert.equal(keepInlineGaps('<strong>kept</strong> <em> word </em>'), '<strong>kept</strong> <em> word </em>');
});

test('the live page description wins over Yoast, and heading ids survive', () => {
  const snap = snapshot([
    post({
      id: 9,
      slug: 'anchors',
      metaDescription: 'From the live page',
      yoast: { title: null, description: 'From Yoast', ogImage: null, articleSection: null, keywords: null },
      contentRendered: '<p><a href="#a">Go</a></p><section id="a"><h2 id="b">B</h2><p>Text here.</p></section>',
    }),
  ]);
  const row = mapSnapshot(snap).posts[0]!;
  assert.equal(row.seoDescription, 'From the live page');
  assert.match(row.body, /<div id="a"><h2 id="b">B<\/h2>/);
});
