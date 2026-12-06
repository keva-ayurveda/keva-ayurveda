import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { blogRoutes } from './routes/blog';
import { isPermission } from './lib/permissions';
import {
  adminListQuery,
  categoryPatchInput,
  isUniqueViolation,
  isValidSlug,
  likePattern,
  pageCount,
  pickRelated,
  postCreateInput,
  postPatchInput,
  prepareBody,
  publicListQuery,
  readingMinutes,
  relatedScore,
  resolveCategories,
  resolvePublishedAt,
  slugify,
  tagCreateInput,
  tagMergeInput,
  tagTargetCategory,
  type RelatedCandidate,
  type RelatedSubject,
} from './lib/blog';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

// ---------------- Slugs ----------------

test('slugify makes lower-case hyphenated ASCII slugs', () => {
  assert.equal(slugify('Ayurvedic Treatment for Fatty Liver'), 'ayurvedic-treatment-for-fatty-liver');
  assert.equal(slugify('  What is PCOS?  Causes & Cure!  '), 'what-is-pcos-causes-and-cure');
  assert.equal(slugify("Keva's 10 Tips — Part 2"), 'kevas-10-tips-part-2');
  assert.equal(slugify('Café Crème'), 'cafe-creme');
  assert.equal(slugify('--a__b--'), 'a-b');
});

test('slugify returns an empty string when nothing usable is left', () => {
  assert.equal(slugify('आयुर्वेद'), '');
  assert.equal(slugify('!!!'), '');
});

test('slugify caps the length at a word boundary and never ends with a hyphen', () => {
  const slug = slugify('word '.repeat(60));
  assert.ok(slug.length <= 120);
  assert.match(slug, /^(word-)*word$/);
  assert.equal(slugify('abcdefghij', 5), 'abcde');
  assert.equal(slugify('abcd efghij', 5), 'abcd');
});

test('every generated slug passes the slug check; hand-typed bad ones do not', () => {
  for (const title of ['Hello World', 'A & B', '10 things', 'x']) assert.equal(isValidSlug(slugify(title)), true, title);
  for (const bad of ['', 'Hello', 'a--b', '-a', 'a-', 'a b', 'a/b', 'a_b', '../x', 'a'.repeat(121)]) {
    assert.equal(isValidSlug(bad), false, bad);
  }
});

// ---------------- Reading time and body ----------------

test('readingMinutes is ~200 words a minute, rounded up, from the text only', () => {
  const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
  assert.equal(readingMinutes(`<p>${words(1)}</p>`), 1);
  assert.equal(readingMinutes(`<p>${words(200)}</p>`), 1);
  assert.equal(readingMinutes(`<p>${words(201)}</p>`), 2);
  assert.equal(readingMinutes(`<h2>${words(500)}</h2><p>${words(500)}</p>`), 5);
  // Markup and attributes are not words.
  assert.equal(readingMinutes(`<p><a href="https://example.com/a/very/long/url" title="one two three">${words(3)}</a></p>`), 1);
});

test('readingMinutes is null when there is nothing to read', () => {
  assert.equal(readingMinutes(''), null);
  assert.equal(readingMinutes(null), null);
  assert.equal(readingMinutes('<p> </p><img src="https://example.com/a.webp">'), null);
});

test('prepareBody sanitises the HTML it stores', () => {
  const { body, readingMinutes: minutes } = prepareBody(
    '<h1>Title</h1><p onclick="steal()">Hello <script>alert(1)</script><a href="javascript:alert(1)">x</a> world</p><iframe src="https://evil.example"></iframe>',
  );
  assert.doesNotMatch(body, /<script|onclick|javascript:|<iframe|<h1/i);
  assert.match(body, /<h2>Title<\/h2>/);
  assert.match(body, /Hello/);
  assert.equal(minutes, 1);
  assert.deepEqual(prepareBody('<script>alert(1)</script>'), { body: '', readingMinutes: null });
});

// ---------------- Input validation ----------------

const validPost = {
  title: 'A post',
  body: '<p>Hello</p>',
  status: 'draft',
  categoryIds: [id(1), id(2)],
  tagIds: [id(3)],
};

test('post input: the minimal valid post parses, and the title is trimmed', () => {
  const parsed = postCreateInput.safeParse({ ...validPost, title: '  A post  ' });
  assert.equal(parsed.success, true);
  assert.equal(parsed.success && parsed.data.title, 'A post');
});

test('post input: required fields, enum, ids and unknown keys are enforced', () => {
  const bad: Record<string, unknown>[] = [
    { ...validPost, title: '   ' },
    { ...validPost, title: undefined },
    { ...validPost, body: undefined },
    { ...validPost, status: 'scheduled' },
    { ...validPost, categoryIds: undefined },
    { ...validPost, categoryIds: ['not-a-uuid'] },
    { ...validPost, categoryIds: [id(1), id(1)] },
    { ...validPost, tagIds: [id(3), id(3)] },
    { ...validPost, primaryCategoryId: 'x' },
    { ...validPost, publishedAt: 'not a date' },
    { ...validPost, body: 'x'.repeat(500_001) },
    { ...validPost, source: 'wordpress' },
    { ...validPost, readingMinutes: 1 },
    { ...validPost, id: id(9) },
  ];
  for (const input of bad) assert.equal(postCreateInput.safeParse(input).success, false, JSON.stringify(input).slice(0, 120));
});

test('post input: empty optional text becomes null, and dates are coerced', () => {
  const parsed = postCreateInput.parse({
    ...validPost,
    excerpt: '  ',
    coverImage: '',
    seoTitle: ' SEO ',
    publishedAt: '2026-10-03T10:00:00.000Z',
  });
  assert.equal(parsed.excerpt, null);
  assert.equal(parsed.coverImage, null);
  assert.equal(parsed.seoTitle, 'SEO');
  assert.equal(parsed.publishedAt?.toISOString(), '2026-10-03T10:00:00.000Z');
});

test('post patch: any subset is accepted, and omitted fields stay undefined (not defaulted)', () => {
  const parsed = postPatchInput.parse({ status: 'published' });
  assert.deepEqual(parsed, { status: 'published' });
  assert.equal(postPatchInput.safeParse({}).success, true);
  assert.equal(postPatchInput.safeParse({ legacyPath: '/x' }).success, false);
  assert.equal(postPatchInput.safeParse({ title: '' }).success, false);
});

test('category, tag and merge inputs', () => {
  assert.equal(tagCreateInput.safeParse({ name: 'Liver' }).success, true);
  assert.equal(tagCreateInput.safeParse({ name: '' }).success, false);
  assert.equal(tagCreateInput.safeParse({ name: 'x', extra: 1 }).success, false);
  assert.equal(categoryPatchInput.safeParse({ position: 2 }).success, true);
  assert.equal(categoryPatchInput.safeParse({ position: -1 }).success, false);
  assert.equal(categoryPatchInput.safeParse({ position: 1.5 }).success, false);
  assert.equal(tagMergeInput.safeParse({ intoId: id(1) }).success, true);
  assert.equal(tagMergeInput.safeParse({ intoId: 'liver' }).success, false);
});

test('list paging: defaults, caps and bad values', () => {
  assert.deepEqual(publicListQuery.parse({}), { page: 1, perPage: 12 });
  assert.deepEqual(publicListQuery.parse({ page: '3', perPage: '24' }), { page: 3, perPage: 24 });
  assert.deepEqual(publicListQuery.parse({ page: '0', perPage: '500' }), { page: 1, perPage: 50 });
  assert.deepEqual(publicListQuery.parse({ page: 'abc', perPage: '-4' }), { page: 1, perPage: 12 });
  assert.equal(adminListQuery.parse({ perPage: '1000' }).perPage, 100);
  assert.equal(adminListQuery.parse({}).perPage, 20);
  assert.equal(adminListQuery.safeParse({ status: 'archived' }).success, false);
  assert.equal(adminListQuery.safeParse({ q: 'x'.repeat(101) }).success, false);
  assert.equal(pageCount(0, 12), 1);
  assert.equal(pageCount(12, 12), 1);
  assert.equal(pageCount(13, 12), 2);
  assert.equal(pageCount(195, 12), 17);
});

test('likePattern escapes wildcards', () => {
  assert.equal(likePattern('liver'), '%liver%');
  assert.equal(likePattern('100%_a\\b'), '%100\\%\\_a\\\\b%');
});

test('isUniqueViolation recognises the Postgres code, direct or wrapped', () => {
  assert.equal(isUniqueViolation({ code: '23505' }), true);
  assert.equal(isUniqueViolation(new Error('x', { cause: { code: '23505' } })), true);
  assert.equal(isUniqueViolation({ code: '23503' }), false);
  assert.equal(isUniqueViolation(null), false);
});

// ---------------- Categories of a post ----------------

test('resolveCategories: exactly one primary, positions follow the given order', () => {
  const byDefault = resolveCategories([id(1), id(2), id(3)], undefined);
  assert.deepEqual('rows' in byDefault && byDefault.rows, [
    { categoryId: id(1), isPrimary: true, position: 0 },
    { categoryId: id(2), isPrimary: false, position: 1 },
    { categoryId: id(3), isPrimary: false, position: 2 },
  ]);
  const chosen = resolveCategories([id(1), id(2), id(3)], id(3));
  assert.deepEqual('rows' in chosen && chosen.rows.filter((r) => r.isPrimary).map((r) => r.categoryId), [id(3)]);
});

test('resolveCategories: a reorder keeps the current primary; a dropped primary falls to the first', () => {
  const kept = resolveCategories([id(2), id(1)], undefined, id(1));
  assert.deepEqual('rows' in kept && kept.rows.find((r) => r.isPrimary)?.categoryId, id(1));
  const dropped = resolveCategories([id(2), id(3)], null, id(1));
  assert.deepEqual('rows' in dropped && dropped.rows.find((r) => r.isPrimary)?.categoryId, id(2));
});

test('resolveCategories: a primary outside the list is refused; no categories means no rows', () => {
  assert.deepEqual(resolveCategories([id(1)], id(2)), { error: 'primary_not_in_categories' });
  assert.deepEqual(resolveCategories([], id(2)), { error: 'primary_not_in_categories' });
  assert.deepEqual(resolveCategories([], null), { rows: [] });
});

// ---------------- Publishing ----------------

test('resolvePublishedAt: first publish is stamped, later saves keep the date', () => {
  const now = day(20);
  assert.equal(resolvePublishedAt('published', undefined, null, now), now);
  assert.equal(resolvePublishedAt('published', null, null, now), now);
  assert.deepEqual(resolvePublishedAt('published', day(5), null, now), day(5));
  assert.deepEqual(resolvePublishedAt('published', undefined, day(3), now), day(3));
  assert.deepEqual(resolvePublishedAt('published', day(7), day(3), now), day(7));
});

test('resolvePublishedAt: a never-published draft has no date; an unpublished post keeps its date', () => {
  const now = day(20);
  assert.equal(resolvePublishedAt('draft', undefined, null, now), null);
  assert.equal(resolvePublishedAt('draft', day(5), null, now), null);
  assert.deepEqual(resolvePublishedAt('draft', undefined, day(3), now), day(3));
  // null never clears a date: it is what keeps the slug locked.
  assert.deepEqual(resolvePublishedAt('draft', null, day(3), now), day(3));
});

// ---------------- Related posts ----------------

const CAT_A = id(101);
const CAT_B = id(102);
const CAT_C = id(103);
const TAG_X = id(201);
const TAG_Y = id(202);
const TAG_Z = id(203);

const subject: RelatedSubject = { primaryCategoryId: CAT_A, categoryIds: [CAT_A, CAT_B], tagIds: [TAG_X, TAG_Y] };
const post = (n: number, at: Date | null, categoryIds: string[] = [], tagIds: string[] = []): RelatedCandidate => ({
  id: id(n),
  publishedAt: at,
  categoryIds,
  tagIds,
});

test('relatedScore: 3 for the primary category, 2 per other shared category, 1 per shared tag', () => {
  assert.equal(relatedScore(subject, { categoryIds: [CAT_A], tagIds: [] }), 3);
  assert.equal(relatedScore(subject, { categoryIds: [CAT_B], tagIds: [] }), 2);
  assert.equal(relatedScore(subject, { categoryIds: [], tagIds: [TAG_X] }), 1);
  assert.equal(relatedScore(subject, { categoryIds: [CAT_A, CAT_B], tagIds: [TAG_X, TAG_Y] }), 7);
  assert.equal(relatedScore(subject, { categoryIds: [CAT_C], tagIds: [TAG_Z] }), 0);
  assert.equal(relatedScore(subject, { categoryIds: [], tagIds: [] }), 0);
});

test('relatedScore: duplicates are not counted twice, and without a primary every category is worth 2', () => {
  assert.equal(relatedScore(subject, { categoryIds: [CAT_A, CAT_A], tagIds: [TAG_X, TAG_X] }), 4);
  const noPrimary: RelatedSubject = { primaryCategoryId: null, categoryIds: [CAT_A, CAT_B], tagIds: [] };
  assert.equal(relatedScore(noPrimary, { categoryIds: [CAT_A, CAT_B], tagIds: [] }), 4);
});

test('pickRelated: highest score first, then newest', () => {
  const picked = pickRelated(subject, [
    post(1, day(10), [], [TAG_X]), // 1
    post(2, day(1), [CAT_A]), // 3
    post(3, day(2), [CAT_A]), // 3, newer than 2
    post(4, day(9), [CAT_B]), // 2
    post(5, day(3), [CAT_A, CAT_B], [TAG_X]), // 6
    post(6, day(30)), // 0
  ]);
  assert.deepEqual(picked, [id(5), id(3), id(2), id(4)]);
});

test('pickRelated: fills with the latest posts when fewer than four are related', () => {
  const picked = pickRelated(subject, [
    post(1, day(1), [CAT_A]),
    post(2, day(5)),
    post(3, day(9)),
    post(4, day(7), [CAT_C], [TAG_Z]),
    post(5, day(2)),
  ]);
  assert.deepEqual(picked, [id(1), id(3), id(4), id(2)]);
});

test('pickRelated: a post with no categories or tags gets the four latest', () => {
  const none: RelatedSubject = { primaryCategoryId: null, categoryIds: [], tagIds: [] };
  const picked = pickRelated(none, [post(1, day(1), [CAT_A]), post(2, day(4)), post(3, day(3)), post(4, day(2)), post(5, day(5))]);
  assert.deepEqual(picked, [id(5), id(2), id(3), id(4)]);
});

test('pickRelated: fewer candidates than the limit, an explicit limit, ties and missing dates', () => {
  assert.deepEqual(pickRelated(subject, []), []);
  assert.deepEqual(pickRelated(subject, [post(1, day(1))]), [id(1)]);
  assert.deepEqual(pickRelated(subject, [post(1, day(1)), post(2, day(2)), post(3, day(3))], 2), [id(3), id(2)]);
  // Same score and date: stable by id, so the page does not reshuffle between requests.
  assert.deepEqual(pickRelated(subject, [post(2, day(1)), post(1, day(1))]), [id(1), id(2)]);
  // A published row without a date sorts as oldest.
  assert.deepEqual(pickRelated(subject, [post(1, null), post(2, day(1))]), [id(2), id(1)]);
});

// ---------------- Routes (no database needed to read them back) ----------------

async function collectRoutes() {
  const app = Fastify();
  const routes: { method: string; url: string; permission: unknown }[] = [];
  app.addHook('onRoute', (r) => {
    for (const method of Array.isArray(r.method) ? r.method : [r.method]) {
      if (method === 'HEAD') continue;
      routes.push({ method, url: r.url, permission: (r.config as { permission?: unknown } | undefined)?.permission });
    }
  });
  await app.register(blogRoutes);
  await app.ready();
  return { app, routes };
}

test('the blog plugin registers exactly the contract routes, with the contract permissions', async () => {
  const { app, routes } = await collectRoutes();
  await app.close();
  const table = Object.fromEntries(routes.map((r) => [`${r.method} ${r.url}`, r.permission ?? null]));
  assert.deepEqual(table, {
    'GET /v1/blog/posts': null,
    'GET /v1/blog/posts/*': null, // wildcard so slugs over 100 characters work
    'GET /v1/blog/slugs': null,
    'GET /v1/blog/categories': null,
    'GET /v1/blog/categories/*': null,
    'GET /v1/blog/tags/*': null, // where an old WordPress tag URL redirects to
    'GET /v1/admin/blog/posts': 'content.read',
    'GET /v1/admin/blog/posts/:id': 'content.read',
    'POST /v1/admin/blog/posts': 'content.publish',
    'PATCH /v1/admin/blog/posts/:id': 'content.publish',
    'DELETE /v1/admin/blog/posts/:id': 'content.delete',
    'GET /v1/admin/blog/categories': 'content.read',
    'POST /v1/admin/blog/categories': 'content.publish',
    'PATCH /v1/admin/blog/categories/:id': 'content.publish',
    'DELETE /v1/admin/blog/categories/:id': 'content.delete',
    'GET /v1/admin/blog/tags': 'content.read',
    'POST /v1/admin/blog/tags': 'content.publish',
    'PATCH /v1/admin/blog/tags/:id': 'content.publish',
    'DELETE /v1/admin/blog/tags/:id': 'content.delete',
    'POST /v1/admin/blog/tags/:id/merge': 'content.delete',
  });
  for (const r of routes.filter((x) => x.url.startsWith('/v1/admin'))) assert.equal(isPermission(r.permission), true, r.url);
});

test('admin blog routes refuse a request without staff sign-in; public routes do not ask for one', async () => {
  const { app, routes } = await collectRoutes();
  for (const r of routes.filter((x) => x.url.startsWith('/v1/admin'))) {
    const res = await app.inject({ method: r.method as 'GET', url: r.url.replace(':id', id(1)), payload: {} });
    // 401 without a token; 503 when the test environment has no database at all. Never a 2xx.
    assert.ok([401, 503].includes(res.statusCode), `${r.method} ${r.url} → ${res.statusCode}`);
  }
  await app.close();
});

// ---------------- Old tag URLs ----------------

test('a tag goes to the category most of its posts share, never Uncategorized', () => {
  assert.equal(
    tagTargetCategory([
      { slug: 'uncategorized', shared: 9, total: 52 },
      { slug: 'general-health', shared: 3, total: 29 },
      { slug: 'ayurveda-recipes', shared: 2, total: 83 },
    ]),
    'general-health',
  );
  // A tie goes to the bigger category, then to the slug, so the answer is stable.
  assert.equal(
    tagTargetCategory([
      { slug: 'panchakarma', shared: 2, total: 2 },
      { slug: 'ayurveda-treatments', shared: 2, total: 117 },
    ]),
    'ayurveda-treatments',
  );
  assert.equal(tagTargetCategory([{ slug: 'b', shared: 1, total: 5 }, { slug: 'a', shared: 1, total: 5 }]), 'a');
  assert.equal(tagTargetCategory([{ slug: 'uncategorized', shared: 4, total: 52 }]), null);
  assert.equal(tagTargetCategory([]), null);
});

test('prepareBody keeps in-page link targets, and only safe ones', () => {
  const { body } = prepareBody(
    '<p><a href="#diet">Diet</a></p><section id="diet" class="x"><h2 id="what-to-eat" style="color:red">What to eat</h2><p>Rice.</p></section>' +
      '<h3 id="bad id">Odd</h3><h3 id="x" onclick="alert(1)">Click</h3>',
  );
  assert.match(body, /<a href="#diet">Diet<\/a>/);
  assert.match(body, /<div id="diet"><h2 id="what-to-eat">What to eat<\/h2><p>Rice\.<\/p><\/div>/);
  assert.match(body, /<h3>Odd<\/h3>/);
  assert.match(body, /<h3 id="x">Click<\/h3>/);
  assert.doesNotMatch(body, /class=|style=|onclick/);
});
