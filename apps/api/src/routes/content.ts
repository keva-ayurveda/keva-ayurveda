import type { FastifyInstance } from 'fastify';
import { db, schema } from '@store/db';
import { and, desc, eq, sql } from 'drizzle-orm';

/**
 * Public content endpoints (read-only).
 *
 * Policies and journal articles share the `pages` table and are separated by `type`. Every
 * query below pins that column explicitly: without it a published article would surface at
 * /policies/<slug> and in the sitemap as a legal page, which is how one table serving two
 * routes goes wrong.
 */
export async function contentRoutes(app: FastifyInstance) {
  /**
   * Index of published pages. Exists so the storefront sitemap can enumerate CMS pages
   * instead of carrying a hardcoded slug list that silently rots when a page is added
   * or unpublished. Returns only what a sitemap entry needs — never page bodies.
   */
  app.get('/v1/pages', async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const rows = await db
      .select({
        slug: schema.pages.slug,
        title: schema.pages.title,
        updatedAt: schema.pages.updatedAt,
      })
      .from(schema.pages)
      .where(and(eq(schema.pages.status, 'published'), eq(schema.pages.type, 'page')));
    return rows;
  });

  app.get<{ Params: { slug: string } }>('/v1/pages/:slug', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [page] = await db
      .select()
      .from(schema.pages)
      .where(
        and(
          eq(schema.pages.slug, req.params.slug),
          eq(schema.pages.status, 'published'),
          eq(schema.pages.type, 'page'),
        ),
      )
      .limit(1);
    if (!page) return reply.code(404).send({ error: 'not found' });
    return page;
  });

  /**
   * Journal index, newest first. Bodies are omitted — the index renders from the excerpt and
   * cover, and shipping every article's full HTML to build one listing page is wasted bytes
   * on a payload the storefront caches for an hour anyway.
   *
   * `publishedAt` is coalesced to `updatedAt` for ordering so an article published before a
   * date was set still sorts sensibly instead of sinking below everything.
   */
  app.get('/v1/articles', async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const rows = await db
      .select({
        slug: schema.pages.slug,
        title: schema.pages.title,
        excerpt: schema.pages.excerpt,
        coverImage: schema.pages.coverImage,
        publishedAt: schema.pages.publishedAt,
        updatedAt: schema.pages.updatedAt,
      })
      .from(schema.pages)
      .where(and(eq(schema.pages.status, 'published'), eq(schema.pages.type, 'article')))
      .orderBy(desc(sql`coalesce(${schema.pages.publishedAt}, ${schema.pages.updatedAt})`));
    return rows;
  });

  app.get<{ Params: { slug: string } }>('/v1/articles/:slug', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [article] = await db
      .select()
      .from(schema.pages)
      .where(
        and(
          eq(schema.pages.slug, req.params.slug),
          eq(schema.pages.status, 'published'),
          eq(schema.pages.type, 'article'),
        ),
      )
      .limit(1);
    if (!article) return reply.code(404).send({ error: 'not found' });
    return article;
  });
}
