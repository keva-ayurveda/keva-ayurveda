import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditAfter } from '../lib/audit';
import { requireRoutePermission, requireStaff } from '../lib/auth';
import type { DbTx } from '../lib/inventory';
import { foreignMediaUrls } from '../lib/media-url';
import { isPermission } from '../lib/permissions';
import {
  adminListQuery,
  categoryCreateInput,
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
  resolveCategories,
  resolvePublishedAt,
  slugify,
  tagCreateInput,
  tagMergeInput,
  tagPatchInput,
  tagTargetCategory,
  type PostCategoryRow,
  type RelatedCandidate,
  type RelatedSubject,
} from '../lib/blog';

/**
 * Blog (Keva-owned; see BLOG.md). The shapes are fixed by docs/plans/blog-contract.md.
 *
 * Public (read-only, published posts only):
 *   GET /v1/blog/posts?page=&perPage=   list, newest first, no bodies
 *   GET /v1/blog/posts/:slug            post + categories + tags + related, in one response
 *   GET /v1/blog/slugs                  for the sitemap
 *   GET /v1/blog/categories             categories with published posts (sitemap)
 *   GET /v1/blog/categories/:slug?page=&perPage=   one category and a page of its posts
 *   GET /v1/blog/tags/:slug             where an old WordPress tag URL redirects to
 *
 * Admin (/v1/admin/blog/…): posts, categories and tags. content.read to look, content.publish to
 * write, content.delete to delete (and to merge tags, which deletes one). Every write is audited.
 *
 * The posts live in their own tables (packages/db/src/schema-blog.ts), not the engine's `pages`.
 */

const posts = schema.blogPosts;
const categories = schema.blogCategories;
const tags = schema.blogTags;
const postCategories = schema.blogPostCategories;
const postTags = schema.blogPostTags;

const NO_DB = { error: 'database not configured' } as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BlogTerm = { slug: string; name: string };

const published = eq(posts.status, 'published');
/** Newest first; a published row without a date (should not happen) sorts last, not first. */
const newestFirst = [sql`${posts.publishedAt} desc nulls last`, desc(posts.id)];

const summaryColumns = {
  id: posts.id,
  slug: posts.slug,
  title: posts.title,
  excerpt: posts.excerpt,
  coverImage: posts.coverImage,
  coverAlt: posts.coverAlt,
  publishedAt: posts.publishedAt,
  updatedAt: posts.updatedAt,
  readingMinutes: posts.readingMinutes,
};

type SummaryRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  coverAlt: string | null;
  publishedAt: Date | null;
  updatedAt: Date;
  readingMinutes: number | null;
};

function toSummary(row: SummaryRow, primary: Map<string, BlogTerm>) {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    coverImage: row.coverImage,
    coverAlt: row.coverAlt,
    publishedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
    readingMinutes: row.readingMinutes,
    primaryCategory: primary.get(row.id) ?? null,
  };
}

/** Primary category of each given post, in one query. */
async function primaryCategoriesOf(postIds: string[]): Promise<Map<string, BlogTerm>> {
  const map = new Map<string, BlogTerm>();
  if (postIds.length === 0) return map;
  const rows = await db
    .select({ postId: postCategories.postId, slug: categories.slug, name: categories.name })
    .from(postCategories)
    .innerJoin(categories, eq(categories.id, postCategories.categoryId))
    .where(and(inArray(postCategories.postId, postIds), eq(postCategories.isPrimary, true)));
  for (const r of rows) map.set(r.postId, { slug: r.slug, name: r.name });
  return map;
}

/** A post's categories (primary first, then by position) and tags (by position). */
async function termsOf(postId: string) {
  const [cats, tgs] = await Promise.all([
    db
      .select({
        id: categories.id,
        slug: categories.slug,
        name: categories.name,
        isPrimary: postCategories.isPrimary,
      })
      .from(postCategories)
      .innerJoin(categories, eq(categories.id, postCategories.categoryId))
      .where(eq(postCategories.postId, postId))
      .orderBy(desc(postCategories.isPrimary), asc(postCategories.position), asc(categories.name)),
    db
      .select({ id: tags.id, slug: tags.slug, name: tags.name })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(eq(postTags.postId, postId))
      .orderBy(asc(postTags.position), asc(tags.name)),
  ]);
  return { categories: cats, tags: tgs };
}

/**
 * Up to four published posts to show under `postId`. The ranking itself is pickRelated
 * (lib/blog.ts); this only gathers what it needs: every other published post's date, plus the
 * join rows for the categories and tags this post has (nothing else can score).
 */
async function relatedTo(postId: string, subject: RelatedSubject) {
  const [others, catRows, tagRows] = await Promise.all([
    db.select({ id: posts.id, publishedAt: posts.publishedAt }).from(posts).where(and(published, ne(posts.id, postId))),
    subject.categoryIds.length
      ? db
          .select({ postId: postCategories.postId, termId: postCategories.categoryId })
          .from(postCategories)
          .where(inArray(postCategories.categoryId, subject.categoryIds))
      : [],
    subject.tagIds.length
      ? db
          .select({ postId: postTags.postId, termId: postTags.tagId })
          .from(postTags)
          .where(inArray(postTags.tagId, subject.tagIds))
      : [],
  ]);
  if (others.length === 0) return [];

  const group = (rows: { postId: string; termId: string }[]) => {
    const map = new Map<string, string[]>();
    for (const r of rows) map.set(r.postId, [...(map.get(r.postId) ?? []), r.termId]);
    return map;
  };
  const catsByPost = group(catRows);
  const tagsByPost = group(tagRows);
  const candidates: RelatedCandidate[] = others.map((o) => ({
    id: o.id,
    publishedAt: o.publishedAt,
    categoryIds: catsByPost.get(o.id) ?? [],
    tagIds: tagsByPost.get(o.id) ?? [],
  }));

  const ids = pickRelated(subject, candidates);
  if (ids.length === 0) return [];
  const [rows, primary] = await Promise.all([
    db.select(summaryColumns).from(posts).where(and(published, inArray(posts.id, ids))),
    primaryCategoriesOf(ids),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [toSummary(row, primary)] : [];
  });
}

// ---------------- Admin helpers ----------------

/** Same rule as the admin plugin: `:id` / `…Id` params are uuids, so a typo is a 400, not a 500. */
async function requireUuidParams(req: FastifyRequest, reply: FastifyReply) {
  const params = (req.params ?? {}) as Record<string, unknown>;
  for (const [name, value] of Object.entries(params)) {
    if (!/(^id|Id)$/.test(name)) continue;
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
      return reply.code(400).send({ error: 'invalid', field: name });
    }
  }
}

const invalid = (reply: FastifyReply, error: z.ZodError) =>
  reply.code(400).send({ error: 'invalid', details: error.flatten() });

const COVER_NOT_ALLOWED = {
  error: 'media_url_not_allowed',
  message: 'The cover image must be uploaded through the admin, so it is checked and compressed.',
} as const;

const categoryColumns = {
  id: categories.id,
  slug: categories.slug,
  name: categories.name,
  description: categories.description,
  position: categories.position,
};
const tagColumns = { id: tags.id, slug: tags.slug, name: tags.name };

/** Ids from `ids` that are not rows of the given term table. */
async function missingIds(table: typeof categories | typeof tags, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const found = await db.select({ id: table.id }).from(table).where(inArray(table.id, ids));
  const have = new Set(found.map((r) => r.id));
  return ids.filter((id) => !have.has(id));
}

async function slugTaken(table: typeof posts | typeof categories | typeof tags, slug: string, exceptId?: string) {
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(exceptId ? and(eq(table.slug, slug), ne(table.id, exceptId)) : eq(table.slug, slug))
    .limit(1);
  return !!row;
}

/**
 * The slug to store for a new row: the one given (must be well-formed) or one made from the
 * name/title. Returns either the slug or the 400 body to send.
 */
function chooseSlug(given: string | undefined, from: string): { slug: string } | { error: { error: string; message: string } } {
  if (given !== undefined) {
    if (!isValidSlug(given)) {
      return { error: { error: 'invalid_slug', message: 'A slug is lowercase letters, digits and single hyphens.' } };
    }
    return { slug: given };
  }
  const slug = slugify(from);
  if (!slug) return { error: { error: 'slug_required', message: 'No slug could be made from the name; send one.' } };
  return { slug };
}

const SLUG_TAKEN = { error: 'slug_taken', message: 'Another entry already uses this slug.' } as const;

async function replacePostCategories(tx: DbTx, postId: string, rows: PostCategoryRow[]) {
  await tx.delete(postCategories).where(eq(postCategories.postId, postId));
  if (rows.length) await tx.insert(postCategories).values(rows.map((r) => ({ postId, ...r })));
}

async function replacePostTags(tx: DbTx, postId: string, tagIds: string[]) {
  await tx.delete(postTags).where(eq(postTags.postId, postId));
  if (tagIds.length) await tx.insert(postTags).values(tagIds.map((tagId, position) => ({ postId, tagId, position })));
}

/** The join rows as stored, in the order the editor chose. */
async function linksOf(postId: string) {
  const [cats, tgs] = await Promise.all([
    db
      .select({ categoryId: postCategories.categoryId, isPrimary: postCategories.isPrimary })
      .from(postCategories)
      .where(eq(postCategories.postId, postId))
      .orderBy(asc(postCategories.position), desc(postCategories.isPrimary)),
    db.select({ tagId: postTags.tagId }).from(postTags).where(eq(postTags.postId, postId)).orderBy(asc(postTags.position)),
  ]);
  return {
    categoryIds: cats.map((c) => c.categoryId),
    primaryCategoryId: cats.find((c) => c.isPrimary)?.categoryId ?? null,
    tagIds: tgs.map((t) => t.tagId),
  };
}

/** AdminPost (contract shape) for one post, or null. */
async function adminPost(id: string) {
  const [row] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  if (!row) return null;
  const [links, primary] = await Promise.all([linksOf(id), primaryCategoriesOf([id])]);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    primaryCategory: primary.get(id) ?? null,
    body: row.body,
    excerpt: row.excerpt,
    coverImage: row.coverImage,
    coverAlt: row.coverAlt,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    readingMinutes: row.readingMinutes,
    ...links,
    source: row.source,
  };
}

/**
 * Public blog reads get a higher rate limit than the API's default 100 a minute per IP.
 *
 * Every visitor's page is rendered by the storefront server, so all of these calls arrive from its
 * few addresses. A cold cache (a build that prerenders every post, or a crawler after a purge) is
 * one request per post in a burst; at the default limit some would get 429 and the page would fail.
 * The reads are cheap, paginated and public, so the higher ceiling costs little.
 */
const PUBLIC_READ = { config: { rateLimit: { max: 1200, timeWindow: '1 minute' } } };

export async function blogRoutes(app: FastifyInstance) {
  // ======================= Public =======================

  app.get('/v1/blog/posts', PUBLIC_READ, async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const { page, perPage } = publicListQuery.parse(req.query ?? {});
    const [rows, counted] = await Promise.all([
      db
        .select(summaryColumns)
        .from(posts)
        .where(published)
        .orderBy(...newestFirst)
        .limit(perPage)
        .offset((page - 1) * perPage),
      db.select({ n: sql<number>`count(*)::int` }).from(posts).where(published),
    ]);
    const total = counted[0]?.n ?? 0;
    const primary = await primaryCategoriesOf(rows.map((r) => r.id));
    return { items: rows.map((r) => toSummary(r, primary)), page, perPage, total, pageCount: pageCount(total, perPage) };
  });

  /** One call for the whole post page: the post, its categories and tags, and the related posts. */
  // A wildcard, not `:slug`: the router rejects a named parameter over 100 characters with a 414, and
  // some imported WordPress slugs are longer than that. Anything that is not a single slug is a 404.
  app.get<{ Params: { '*': string } }>('/v1/blog/posts/*', PUBLIC_READ, async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const slug = req.params['*'];
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 200) return reply.code(404).send({ error: 'not found' });
    const [row] = await db
      .select()
      .from(posts)
      .where(and(eq(posts.slug, slug), published))
      .limit(1);
    if (!row) return reply.code(404).send({ error: 'not found' });

    const terms = await termsOf(row.id);
    const primary = terms.categories.find((c) => c.isPrimary) ?? null;
    const related = await relatedTo(row.id, {
      primaryCategoryId: primary?.id ?? null,
      categoryIds: terms.categories.map((c) => c.id),
      tagIds: terms.tags.map((t) => t.id),
    });
    const term = (t: BlogTerm): BlogTerm => ({ slug: t.slug, name: t.name });
    return {
      post: {
        ...toSummary(row, new Map(primary ? [[row.id, term(primary)]] : [])),
        body: row.body,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        updatedAt: row.updatedAt.toISOString(),
      },
      categories: terms.categories.map(term),
      tags: terms.tags.map(term),
      related,
    };
  });

  /** Every published slug, for the sitemap. Never bodies. */
  app.get('/v1/blog/slugs', PUBLIC_READ, async (_req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const rows = await db
      .select({ slug: posts.slug, updatedAt: posts.updatedAt })
      .from(posts)
      .where(published)
      .orderBy(...newestFirst);
    return rows.map((r) => ({ slug: r.slug, updatedAt: r.updatedAt.toISOString() }));
  });

  /** Categories that have published posts, for the sitemap and prerendering. `updatedAt` is the newest post's. */
  app.get('/v1/blog/categories', PUBLIC_READ, async (_req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const rows = await db
      .select({
        slug: categories.slug,
        name: categories.name,
        postCount: sql<number>`count(*)::int`,
        updatedAt: sql<Date>`max(${posts.updatedAt})`,
      })
      .from(categories)
      .innerJoin(postCategories, eq(postCategories.categoryId, categories.id))
      .innerJoin(posts, and(eq(posts.id, postCategories.postId), published))
      .groupBy(categories.id)
      .orderBy(asc(categories.name));
    return rows.map((r) => ({ slug: r.slug, name: r.name, postCount: r.postCount, updatedAt: new Date(r.updatedAt).toISOString() }));
  });

  /** One category with a page of its published posts, newest first. 404 when there is no such category. */
  app.get<{ Params: { '*': string } }>('/v1/blog/categories/*', PUBLIC_READ, async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const slug = req.params['*'];
    if (!isValidSlug(slug)) return reply.code(404).send({ error: 'not found' });
    const [category] = await db
      .select({ id: categories.id, slug: categories.slug, name: categories.name, description: categories.description })
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1);
    if (!category) return reply.code(404).send({ error: 'not found' });

    const { page, perPage } = publicListQuery.parse(req.query ?? {});
    const inCategory = and(
      published,
      sql`exists (select 1 from ${postCategories} where ${postCategories.postId} = ${posts.id} and ${postCategories.categoryId} = ${category.id})`,
    );
    const [rows, counted] = await Promise.all([
      db
        .select(summaryColumns)
        .from(posts)
        .where(inCategory)
        .orderBy(...newestFirst)
        .limit(perPage)
        .offset((page - 1) * perPage),
      db.select({ n: sql<number>`count(*)::int` }).from(posts).where(inCategory),
    ]);
    const total = counted[0]?.n ?? 0;
    const primary = await primaryCategoriesOf(rows.map((r) => r.id));
    return {
      category: { slug: category.slug, name: category.name, description: category.description?.trim() || null },
      items: rows.map((r) => toSummary(r, primary)),
      page,
      perPage,
      total,
      pageCount: pageCount(total, perPage),
    };
  });

  /**
   * Where an old WordPress tag URL should go. There are no tag pages on the new site; each tag points at
   * the category most of its posts share (tagTargetCategory), or /blog. 404 for a tag that does not exist,
   * which the storefront answers with 410.
   */
  app.get<{ Params: { '*': string } }>('/v1/blog/tags/*', PUBLIC_READ, async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const slug = req.params['*'];
    if (!isValidSlug(slug)) return reply.code(404).send({ error: 'not found' });
    const [tag] = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, slug)).limit(1);
    if (!tag) return reply.code(404).send({ error: 'not found' });

    const counts = await db
      .select({
        slug: categories.slug,
        shared: sql<number>`count(*)::int`,
        total: sql<number>`(select count(*)::int from ${postCategories} pc2 join ${posts} p2 on p2.id = pc2.post_id
          where pc2.category_id = ${categories.id} and p2.status = 'published')`,
      })
      .from(postTags)
      .innerJoin(posts, and(eq(posts.id, postTags.postId), published))
      .innerJoin(postCategories, eq(postCategories.postId, posts.id))
      .innerJoin(categories, eq(categories.id, postCategories.categoryId))
      .where(eq(postTags.tagId, tag.id))
      .groupBy(categories.id);
    const target = tagTargetCategory(counts);
    return { slug, target: target ? `/category/${target}` : '/blog' };
  });

  // ======================= Admin =======================
  // Its own scope with the same guards the admin plugin (routes/admin.ts) puts on its routes, in
  // the same order: a route must declare a permission or the server refuses to start; then staff
  // sign-in (with MFA), the role check for that permission, and uuid path params.
  await app.register(blogAdminRoutes);
}

export async function blogAdminRoutes(app: FastifyInstance) {
  app.addHook('onRoute', (route) => {
    const permission = (route.config as { permission?: unknown } | undefined)?.permission;
    if (!isPermission(permission)) {
      const methods = Array.isArray(route.method) ? route.method.join(',') : route.method;
      throw new Error(`admin route ${methods} ${route.url} must declare config.permission (lib/permissions.ts)`);
    }
  });
  app.addHook('preHandler', requireStaff);
  app.addHook('preHandler', requireRoutePermission);
  app.addHook('preHandler', requireUuidParams);

  // ---------------- Posts ----------------

  app.get('/v1/admin/blog/posts', perm('content.read'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const query = adminListQuery.safeParse(req.query ?? {});
    if (!query.success) return invalid(reply, query.error);
    const { page, perPage, q, status, category, tag } = query.data;

    const conds: SQL[] = [];
    if (q) {
      const match = or(ilike(posts.title, likePattern(q)), ilike(posts.slug, likePattern(q)));
      if (match) conds.push(match);
    }
    if (status) conds.push(eq(posts.status, status));
    if (category) {
      conds.push(
        inArray(
          posts.id,
          db
            .select({ id: postCategories.postId })
            .from(postCategories)
            .innerJoin(categories, eq(categories.id, postCategories.categoryId))
            .where(UUID_RE.test(category) ? eq(categories.id, category) : eq(categories.slug, category)),
        ),
      );
    }
    if (tag) {
      conds.push(
        inArray(
          posts.id,
          db
            .select({ id: postTags.postId })
            .from(postTags)
            .innerJoin(tags, eq(tags.id, postTags.tagId))
            .where(UUID_RE.test(tag) ? eq(tags.id, tag) : eq(tags.slug, tag)),
        ),
      );
    }
    const where = conds.length ? and(...conds) : undefined;

    const [rows, counted] = await Promise.all([
      db
        .select({
          id: posts.id,
          slug: posts.slug,
          title: posts.title,
          status: posts.status,
          publishedAt: posts.publishedAt,
          updatedAt: posts.updatedAt,
        })
        .from(posts)
        .where(where)
        .orderBy(desc(posts.updatedAt), desc(posts.id))
        .limit(perPage)
        .offset((page - 1) * perPage),
      db.select({ n: sql<number>`count(*)::int` }).from(posts).where(where),
    ]);
    const total = counted[0]?.n ?? 0;
    const primary = await primaryCategoriesOf(rows.map((r) => r.id));
    return {
      items: rows.map((r) => ({
        ...r,
        publishedAt: r.publishedAt?.toISOString() ?? null,
        updatedAt: r.updatedAt.toISOString(),
        primaryCategory: primary.get(r.id) ?? null,
      })),
      page,
      perPage,
      total,
      pageCount: pageCount(total, perPage),
    };
  });

  app.get<{ Params: { id: string } }>('/v1/admin/blog/posts/:id', perm('content.read'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const post = await adminPost(req.params.id);
    if (!post) return reply.code(404).send({ error: 'not found' });
    return post;
  });

  app.post('/v1/admin/blog/posts', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = postCreateInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;

    const chosen = chooseSlug(input.slug, input.title);
    if ('error' in chosen) return reply.code(400).send(chosen.error);
    if (input.coverImage && foreignMediaUrls([input.coverImage]).length) {
      return reply.code(400).send({ ...COVER_NOT_ALLOWED, urls: [input.coverImage] });
    }
    const cats = resolveCategories(input.categoryIds, input.primaryCategoryId);
    if ('error' in cats) return reply.code(400).send({ error: cats.error });
    const [noCategory, noTag] = await Promise.all([missingIds(categories, input.categoryIds), missingIds(tags, input.tagIds)]);
    if (noCategory.length) return reply.code(400).send({ error: 'unknown_category', ids: noCategory });
    if (noTag.length) return reply.code(400).send({ error: 'unknown_tag', ids: noTag });
    if (await slugTaken(posts, chosen.slug)) return reply.code(409).send(SLUG_TAKEN);

    const now = new Date();
    let id: string;
    try {
      id = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(posts)
          .values({
            slug: chosen.slug,
            title: input.title,
            ...prepareBody(input.body),
            excerpt: input.excerpt ?? null,
            coverImage: input.coverImage ?? null,
            coverAlt: input.coverAlt ?? null,
            seoTitle: input.seoTitle ?? null,
            seoDescription: input.seoDescription ?? null,
            status: input.status,
            publishedAt: resolvePublishedAt(input.status, input.publishedAt, null, now),
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: posts.id });
        await replacePostCategories(tx, row!.id, cats.rows);
        await replacePostTags(tx, row!.id, input.tagIds);
        return row!.id;
      });
    } catch (err) {
      // Lost a race with another save for the same slug.
      if (isUniqueViolation(err)) return reply.code(409).send(SLUG_TAKEN);
      throw err;
    }
    await auditAfter(req, {
      action: 'blog_post.create',
      entityType: 'blog_post',
      entityId: id,
      changes: { after: { slug: chosen.slug, title: input.title, status: input.status } },
    });
    return reply.code(201).send(await adminPost(id));
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/blog/posts/:id', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = postPatchInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const { id } = req.params;

    const [existing] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
    if (!existing) return reply.code(404).send({ error: 'not found' });

    // The slug is the public URL. Once a post has been live, other sites and Google hold that
    // URL, so it no longer changes here (a rename needs a redirect, which is a deliberate act).
    const slugChanged = input.slug !== undefined && input.slug !== existing.slug;
    if (slugChanged) {
      if (existing.publishedAt) {
        return reply.code(409).send({
          error: 'slug_locked',
          message: 'This post has been published, so its URL can no longer change.',
        });
      }
      if (!isValidSlug(input.slug!)) {
        return reply
          .code(400)
          .send({ error: 'invalid_slug', message: 'A slug is lowercase letters, digits and single hyphens.' });
      }
      if (await slugTaken(posts, input.slug!, id)) return reply.code(409).send(SLUG_TAKEN);
    }

    if (
      input.coverImage &&
      foreignMediaUrls([input.coverImage], existing.coverImage ? [existing.coverImage] : []).length
    ) {
      return reply.code(400).send({ ...COVER_NOT_ALLOWED, urls: [input.coverImage] });
    }

    // Categories: a new list replaces the old one; a new primary alone must be one the post has.
    let categoryRows: PostCategoryRow[] | undefined;
    if (input.categoryIds !== undefined || input.primaryCategoryId !== undefined) {
      const current = await linksOf(id);
      const cats = resolveCategories(
        input.categoryIds ?? current.categoryIds,
        input.primaryCategoryId,
        current.primaryCategoryId,
      );
      if ('error' in cats) return reply.code(400).send({ error: cats.error });
      categoryRows = cats.rows;
    }
    const [noCategory, noTag] = await Promise.all([
      missingIds(categories, input.categoryIds ?? []),
      missingIds(tags, input.tagIds ?? []),
    ]);
    if (noCategory.length) return reply.code(400).send({ error: 'unknown_category', ids: noCategory });
    if (noTag.length) return reply.code(400).send({ error: 'unknown_tag', ids: noTag });

    const status = input.status ?? (existing.status === 'published' ? 'published' : 'draft');
    const publishedAt = resolvePublishedAt(status, input.publishedAt, existing.publishedAt);
    const set = {
      ...(slugChanged ? { slug: input.slug! } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.body !== undefined ? prepareBody(input.body) : {}),
      ...(input.excerpt !== undefined ? { excerpt: input.excerpt } : {}),
      ...(input.coverImage !== undefined ? { coverImage: input.coverImage } : {}),
      ...(input.coverAlt !== undefined ? { coverAlt: input.coverAlt } : {}),
      ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
      ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
      status,
      publishedAt,
      updatedAt: new Date(),
    };

    try {
      await db.transaction(async (tx) => {
        await tx.update(posts).set(set).where(eq(posts.id, id));
        if (categoryRows) await replacePostCategories(tx, id, categoryRows);
        if (input.tagIds !== undefined) await replacePostTags(tx, id, input.tagIds);
      });
    } catch (err) {
      if (isUniqueViolation(err)) return reply.code(409).send(SLUG_TAKEN);
      throw err;
    }
    await auditAfter(req, {
      action: existing.status !== 'published' && status === 'published' ? 'blog_post.publish' : 'blog_post.update',
      entityType: 'blog_post',
      entityId: id,
      // Which fields were sent, and the before/after of the two that change what is public.
      // Bodies are left out: they are large and the post itself is the record.
      changes: {
        fields: Object.keys(input),
        before: { slug: existing.slug, status: existing.status },
        after: { slug: set.slug ?? existing.slug, status },
      },
    });
    return adminPost(id);
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/blog/posts/:id', perm('content.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    // Join rows go with the post (on delete cascade).
    const [gone] = await db
      .delete(posts)
      .where(eq(posts.id, req.params.id))
      .returning({ id: posts.id, slug: posts.slug, title: posts.title, status: posts.status });
    if (!gone) return reply.code(404).send({ error: 'not found' });
    await auditAfter(req, {
      action: 'blog_post.delete',
      entityType: 'blog_post',
      entityId: gone.id,
      changes: { before: { slug: gone.slug, title: gone.title, status: gone.status } },
    });
    return reply.code(204).send();
  });

  // ---------------- Categories ----------------

  app.get('/v1/admin/blog/categories', perm('content.read'), async (_req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    return db
      .select({ ...categoryColumns, postCount: sql<number>`count(${postCategories.postId})::int` })
      .from(categories)
      .leftJoin(postCategories, eq(postCategories.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(asc(categories.position), asc(categories.name));
  });

  app.post('/v1/admin/blog/categories', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = categoryCreateInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const chosen = chooseSlug(parsed.data.slug, parsed.data.name);
    if ('error' in chosen) return reply.code(400).send(chosen.error);
    if (await slugTaken(categories, chosen.slug)) return reply.code(409).send(SLUG_TAKEN);
    try {
      const [row] = await db
        .insert(categories)
        .values({ slug: chosen.slug, name: parsed.data.name, description: parsed.data.description ?? null })
        .returning(categoryColumns);
      await auditAfter(req, {
        action: 'blog_category.create',
        entityType: 'blog_category',
        entityId: row!.id,
        changes: { after: { slug: row!.slug, name: row!.name } },
      });
      return reply.code(201).send(row);
    } catch (err) {
      if (isUniqueViolation(err)) return reply.code(409).send(SLUG_TAKEN);
      throw err;
    }
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/blog/categories/:id', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = categoryPatchInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const { id } = req.params;
    const [existing] = await db.select(categoryColumns).from(categories).where(eq(categories.id, id)).limit(1);
    if (!existing) return reply.code(404).send({ error: 'not found' });
    if (input.slug !== undefined && input.slug !== existing.slug) {
      if (!isValidSlug(input.slug)) return reply.code(400).send({ error: 'invalid_slug' });
      if (await slugTaken(categories, input.slug, id)) return reply.code(409).send(SLUG_TAKEN);
    }
    try {
      const [row] = await db
        .update(categories)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.position !== undefined ? { position: input.position } : {}),
          updatedAt: new Date(),
        })
        .where(eq(categories.id, id))
        .returning(categoryColumns);
      await auditAfter(req, {
        action: 'blog_category.update',
        entityType: 'blog_category',
        entityId: id,
        changes: { before: existing, after: row },
      });
      return row;
    } catch (err) {
      if (isUniqueViolation(err)) return reply.code(409).send(SLUG_TAKEN);
      throw err;
    }
  });

  /**
   * A category that posts still use is not deleted out from under them: the request has to say
   * where those posts go (`?reassignTo=<category id>`). A post already in the target keeps one
   * row; a post whose primary category was the deleted one gets the target as its primary.
   */
  app.delete<{ Params: { id: string }; Querystring: { reassignTo?: string } }>(
    '/v1/admin/blog/categories/:id',
    perm('content.delete'),
    async (req, reply) => {
      if (!db) return reply.code(503).send(NO_DB);
      const { id } = req.params;
      const query = z.object({ reassignTo: z.string().uuid().optional() }).safeParse(req.query ?? {});
      if (!query.success) return reply.code(400).send({ error: 'invalid', field: 'reassignTo' });
      const { reassignTo } = query.data;

      const [existing] = await db.select(categoryColumns).from(categories).where(eq(categories.id, id)).limit(1);
      if (!existing) return reply.code(404).send({ error: 'not found' });
      if (reassignTo === id) return reply.code(400).send({ error: 'invalid', field: 'reassignTo' });
      if (reassignTo && (await missingIds(categories, [reassignTo])).length) {
        return reply.code(400).send({ error: 'unknown_category', ids: [reassignTo] });
      }

      const result = await db.transaction(async (tx) => {
        const used = await tx
          .select({ postId: postCategories.postId, isPrimary: postCategories.isPrimary })
          .from(postCategories)
          .where(eq(postCategories.categoryId, id));
        if (used.length && !reassignTo) return { refused: used.length };
        if (used.length && reassignTo) {
          const postIds = used.map((u) => u.postId);
          const already = await tx
            .select({ postId: postCategories.postId })
            .from(postCategories)
            .where(and(eq(postCategories.categoryId, reassignTo), inArray(postCategories.postId, postIds)));
          const inTarget = already.map((a) => a.postId);
          if (inTarget.length) {
            // These posts have both categories: drop the old row, and hand its primary flag over.
            const promote = used.filter((u) => u.isPrimary && inTarget.includes(u.postId)).map((u) => u.postId);
            await tx
              .delete(postCategories)
              .where(and(eq(postCategories.categoryId, id), inArray(postCategories.postId, inTarget)));
            if (promote.length) {
              await tx
                .update(postCategories)
                .set({ isPrimary: true })
                .where(and(eq(postCategories.categoryId, reassignTo), inArray(postCategories.postId, promote)));
            }
          }
          // Everyone else: the same row (position, primary flag) now points at the target.
          await tx.update(postCategories).set({ categoryId: reassignTo }).where(eq(postCategories.categoryId, id));
          await tx.update(posts).set({ updatedAt: new Date() }).where(inArray(posts.id, postIds));
        }
        await tx.delete(categories).where(eq(categories.id, id));
        return { moved: used.length };
      });
      if ('refused' in result) {
        return reply.code(409).send({
          error: 'category_in_use',
          message: 'Posts still use this category. Choose a category to move them to.',
          postCount: result.refused,
        });
      }
      await auditAfter(req, {
        action: 'blog_category.delete',
        entityType: 'blog_category',
        entityId: id,
        changes: { before: existing, reassignedTo: reassignTo ?? null, postsMoved: result.moved },
      });
      return reply.code(204).send();
    },
  );

  // ---------------- Tags ----------------

  app.get<{ Querystring: { q?: string } }>('/v1/admin/blog/tags', perm('content.read'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const q = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    return db
      .select({ ...tagColumns, postCount: sql<number>`count(${postTags.postId})::int` })
      .from(tags)
      .leftJoin(postTags, eq(postTags.tagId, tags.id))
      .where(q ? or(ilike(tags.name, likePattern(q)), ilike(tags.slug, likePattern(q))) : undefined)
      .groupBy(tags.id)
      .orderBy(asc(tags.name));
  });

  /**
   * Creating a tag whose slug exists returns that tag (200) instead of failing: the post editor
   * creates tags as they are typed, and "it is already there" is what the editor wanted anyway.
   */
  app.post('/v1/admin/blog/tags', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = tagCreateInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const chosen = chooseSlug(parsed.data.slug, parsed.data.name);
    if ('error' in chosen) return reply.code(400).send(chosen.error);
    const [row] = await db
      .insert(tags)
      .values({ slug: chosen.slug, name: parsed.data.name })
      .onConflictDoNothing({ target: tags.slug })
      .returning(tagColumns);
    if (!row) {
      const [same] = await db.select(tagColumns).from(tags).where(eq(tags.slug, chosen.slug)).limit(1);
      return reply.code(200).send(same);
    }
    await auditAfter(req, {
      action: 'blog_tag.create',
      entityType: 'blog_tag',
      entityId: row.id,
      changes: { after: { slug: row.slug, name: row.name } },
    });
    return reply.code(201).send(row);
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/blog/tags/:id', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = tagPatchInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const { id } = req.params;
    const [existing] = await db.select(tagColumns).from(tags).where(eq(tags.id, id)).limit(1);
    if (!existing) return reply.code(404).send({ error: 'not found' });
    if (input.slug !== undefined && input.slug !== existing.slug) {
      if (!isValidSlug(input.slug)) return reply.code(400).send({ error: 'invalid_slug' });
      if (await slugTaken(tags, input.slug, id)) return reply.code(409).send(SLUG_TAKEN);
    }
    if (input.name === undefined && input.slug === undefined) return existing;
    try {
      const [row] = await db
        .update(tags)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
        })
        .where(eq(tags.id, id))
        .returning(tagColumns);
      await auditAfter(req, {
        action: 'blog_tag.update',
        entityType: 'blog_tag',
        entityId: id,
        changes: { before: existing, after: row },
      });
      return row;
    } catch (err) {
      if (isUniqueViolation(err)) return reply.code(409).send(SLUG_TAKEN);
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/blog/tags/:id', perm('content.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const { id } = req.params;
    const gone = await db.transaction(async (tx) => {
      const used = await tx.select({ postId: postTags.postId }).from(postTags).where(eq(postTags.tagId, id));
      // The tag comes off its posts with it (on delete cascade).
      const [row] = await tx.delete(tags).where(eq(tags.id, id)).returning(tagColumns);
      if (row && used.length) {
        await tx
          .update(posts)
          .set({ updatedAt: new Date() })
          .where(
            inArray(
              posts.id,
              used.map((u) => u.postId),
            ),
          );
      }
      return row ? { row, posts: used.length } : null;
    });
    if (!gone) return reply.code(404).send({ error: 'not found' });
    await auditAfter(req, {
      action: 'blog_tag.delete',
      entityType: 'blog_tag',
      entityId: id,
      changes: { before: gone.row, postsAffected: gone.posts },
    });
    return reply.code(204).send();
  });

  /** Merge tag `:id` into `intoId`: its posts get `intoId` (once), then `:id` is deleted. */
  app.post<{ Params: { id: string } }>('/v1/admin/blog/tags/:id/merge', perm('content.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const parsed = tagMergeInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const { id } = req.params;
    const { intoId } = parsed.data;
    if (intoId === id) return reply.code(400).send({ error: 'invalid', message: 'A tag cannot be merged into itself.' });

    const found = await db.select(tagColumns).from(tags).where(inArray(tags.id, [id, intoId]));
    const from = found.find((t) => t.id === id);
    const into = found.find((t) => t.id === intoId);
    if (!from) return reply.code(404).send({ error: 'not found' });
    if (!into) return reply.code(400).send({ error: 'unknown_tag', ids: [intoId] });

    const moved = await db.transaction(async (tx) => {
      const used = await tx.select({ postId: postTags.postId }).from(postTags).where(eq(postTags.tagId, id));
      const postIds = used.map((u) => u.postId);
      if (postIds.length) {
        const already = await tx
          .select({ postId: postTags.postId })
          .from(postTags)
          .where(and(eq(postTags.tagId, intoId), inArray(postTags.postId, postIds)));
        const inTarget = already.map((a) => a.postId);
        // Posts that already carry the kept tag just lose the merged one; the rest keep their
        // row (and its position) under the kept tag.
        if (inTarget.length) {
          await tx.delete(postTags).where(and(eq(postTags.tagId, id), inArray(postTags.postId, inTarget)));
        }
        await tx.update(postTags).set({ tagId: intoId }).where(eq(postTags.tagId, id));
        await tx.update(posts).set({ updatedAt: new Date() }).where(inArray(posts.id, postIds));
      }
      await tx.delete(tags).where(eq(tags.id, id));
      return postIds.length;
    });
    await auditAfter(req, {
      action: 'blog_tag.merge',
      entityType: 'blog_tag',
      entityId: id,
      changes: { before: from, mergedInto: into, postsMoved: moved },
    });
    return { ...into, postsMoved: moved };
  });
}
