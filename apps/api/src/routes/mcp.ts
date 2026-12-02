import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requireAuth } from '../lib/auth';
import { hasServiceKey } from '../lib/mcp';

/**
 * Routes that back the MCP service (apps/mcp).
 *
 *  - /v1/internal/mcp/*      OAuth state the MCP service keeps here rather than in its own memory:
 *                            spent authorization codes and connection grants with single-use
 *                            refresh tokens. Service key only; anyone else gets a plain 404.
 *  - /v1/account/ai-connections  The signed-in shopper's connected assistants, for the account
 *                            page. Website sign-in only: an assistant cannot list or revoke grants,
 *                            because these routes are not in CUSTOMER_MCP_ROUTES.
 *  - /v1/catalog/products    Public catalogue in one read, for the shopper connector's search.
 */

const AUDIENCES = ['admin', 'account'] as const;
const SCOPES = new Set(['admin:read', 'orders:read', 'wishlist:write']);

async function serviceOnly(req: FastifyRequest, reply: FastifyReply) {
  if (!hasServiceKey(req)) return reply.code(404).send({ error: 'not found' });
  if (!db) return reply.code(503).send({ error: 'database not configured' });
}

const userIdOf = (req: FastifyRequest) => (req as FastifyRequest & { userId: string }).userId;

export async function mcpRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------------ internal (MCP service only)
  app.register(async (internal) => {
    internal.addHook('preHandler', serviceOnly);

    /**
     * Exchange an authorization code: spend the code and open a grant, atomically. A code that was
     * already spent is refused (409) without creating anything — the only thing a replayed code
     * gets is an error.
     */
    internal.post('/v1/internal/mcp/grants', async (req, reply) => {
      const body = z
        .object({
          codeJti: z.string().uuid(),
          codeExp: z.number().int().positive(),
          subjectId: z.string().uuid(),
          audience: z.enum(AUDIENCES),
          clientName: z.string().trim().min(1).max(80),
          scopes: z.array(z.string()).max(10),
          refreshJti: z.string().uuid(),
        })
        .safeParse(req.body);
      if (!body.success || !body.data.scopes.every((s) => SCOPES.has(s))) {
        return reply.code(400).send({ error: 'invalid' });
      }
      const b = body.data;
      const result = await db!.transaction(async (tx) => {
        await tx.delete(schema.mcpUsedCodes).where(lt(schema.mcpUsedCodes.expiresAt, new Date()));
        const spent = await tx
          .insert(schema.mcpUsedCodes)
          .values({ jti: b.codeJti, expiresAt: new Date(b.codeExp * 1000) })
          .onConflictDoNothing()
          .returning({ jti: schema.mcpUsedCodes.jti });
        if (!spent.length) return null;
        const [grant] = await tx
          .insert(schema.mcpGrants)
          .values({
            subjectId: b.subjectId,
            audience: b.audience,
            clientName: b.clientName,
            scopes: b.scopes,
            refreshJti: b.refreshJti,
          })
          .returning({ id: schema.mcpGrants.id });
        return grant ?? null;
      });
      if (!result) return reply.code(409).send({ error: 'code_used' });
      return reply.code(201).send({ grantId: result.id });
    });

    /**
     * Rotate a grant's refresh token. Succeeds only when `oldJti` is the grant's current token.
     * Any other token for a live grant is a copy of one already used, so the grant is revoked and
     * every token under it dies (409). A revoked or unknown grant is 410.
     */
    internal.post<{ Params: { id: string } }>('/v1/internal/mcp/grants/:id/rotate', async (req, reply) => {
      const body = z
        .object({ oldJti: z.string().uuid(), newJti: z.string().uuid(), audience: z.enum(AUDIENCES) })
        .safeParse(req.body);
      if (!body.success || !z.string().uuid().safeParse(req.params.id).success) {
        return reply.code(400).send({ error: 'invalid' });
      }
      const { oldJti, newJti, audience } = body.data;
      const [rotated] = await db!
        .update(schema.mcpGrants)
        .set({ refreshJti: newJti, lastUsedAt: new Date() })
        .where(
          and(
            eq(schema.mcpGrants.id, req.params.id),
            eq(schema.mcpGrants.audience, audience),
            eq(schema.mcpGrants.refreshJti, oldJti),
            isNull(schema.mcpGrants.revokedAt),
          ),
        )
        .returning({ subjectId: schema.mcpGrants.subjectId, scopes: schema.mcpGrants.scopes });
      if (rotated) return rotated;

      const [grant] = await db!
        .select({ revokedAt: schema.mcpGrants.revokedAt })
        .from(schema.mcpGrants)
        .where(and(eq(schema.mcpGrants.id, req.params.id), eq(schema.mcpGrants.audience, audience)))
        .limit(1);
      if (!grant || grant.revokedAt) return reply.code(410).send({ error: 'revoked' });

      await db!
        .update(schema.mcpGrants)
        .set({ revokedAt: new Date(), revokedReason: 'refresh_token_reuse' })
        .where(eq(schema.mcpGrants.id, req.params.id));
      req.log.warn({ grantId: req.params.id }, '[mcp] refresh token reuse — grant revoked');
      return reply.code(409).send({ error: 'reuse_detected' });
    });
  });

  // ------------------------------------------------------------------ shopper: connected assistants
  app.register(async (customer) => {
    customer.addHook('preHandler', requireAuth);

    customer.get('/v1/account/ai-connections', async (req) => {
      if (!db) return [];
      return db
        .select({
          id: schema.mcpGrants.id,
          clientName: schema.mcpGrants.clientName,
          scopes: schema.mcpGrants.scopes,
          createdAt: schema.mcpGrants.createdAt,
          lastUsedAt: schema.mcpGrants.lastUsedAt,
        })
        .from(schema.mcpGrants)
        .where(
          and(
            eq(schema.mcpGrants.subjectId, userIdOf(req)),
            eq(schema.mcpGrants.audience, 'account'),
            isNull(schema.mcpGrants.revokedAt),
          ),
        )
        .orderBy(desc(schema.mcpGrants.lastUsedAt));
    });

    customer.delete<{ Params: { id: string } }>('/v1/account/ai-connections/:id', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: 'not found' });
      const [row] = await db
        .update(schema.mcpGrants)
        .set({ revokedAt: new Date(), revokedReason: 'revoked_by_customer' })
        .where(
          and(
            eq(schema.mcpGrants.id, req.params.id),
            eq(schema.mcpGrants.subjectId, userIdOf(req)),
            eq(schema.mcpGrants.audience, 'account'),
            isNull(schema.mcpGrants.revokedAt),
          ),
        )
        .returning({ id: schema.mcpGrants.id });
      if (!row) return reply.code(404).send({ error: 'not found' });
      return reply.code(204).send();
    });
  });

  // ------------------------------------------------------------------ public catalogue, one read
  /**
   * Every active product with its sellable variants (size, colour, price, in stock — never stock
   * counts), tags, first image and collections. ~40 products, so the shopper connector caches the
   * whole list for a minute and filters it in memory rather than paging through the API.
   */
  app.get('/v1/catalog/products', async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const products = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.status, 'active'))
      .orderBy(desc(schema.products.publishedAt));
    if (!products.length) return { products: [] };
    const ids = products.map((p) => p.id);

    const [variants, stock, media, links] = await Promise.all([
      db
        .select()
        .from(schema.variants)
        .where(and(inArray(schema.variants.productId, ids), eq(schema.variants.isActive, true)))
        .orderBy(asc(schema.variants.position)),
      db
        .select({
          variantId: schema.inventoryLevels.variantId,
          available: sql<number>`COALESCE(SUM(${schema.inventoryLevels.available}), 0)::int`,
        })
        .from(schema.inventoryLevels)
        .groupBy(schema.inventoryLevels.variantId),
      db
        .select({ productId: schema.productMedia.productId, path: schema.productMedia.storagePath, position: schema.productMedia.position })
        .from(schema.productMedia)
        .where(inArray(schema.productMedia.productId, ids))
        .orderBy(asc(schema.productMedia.position)),
      db
        .select({ productId: schema.collectionProducts.productId, handle: schema.collections.handle })
        .from(schema.collectionProducts)
        .innerJoin(schema.collections, eq(schema.collections.id, schema.collectionProducts.collectionId))
        .where(inArray(schema.collectionProducts.productId, ids)),
    ]);

    const inStock = new Map(stock.map((s) => [s.variantId, s.available > 0]));
    reply.header('cache-control', 'public, max-age=30, s-maxage=60');
    return {
      products: products.map((p) => ({
        id: p.id,
        handle: p.handle,
        title: p.title,
        productType: p.productType,
        tags: p.tags,
        description: p.description,
        customPrintEligible: p.customPrintEligible,
        imagePath: media.find((m) => m.productId === p.id)?.path ?? null,
        collections: links.filter((l) => l.productId === p.id).map((l) => l.handle),
        variants: variants
          .filter((v) => v.productId === p.id)
          .map((v) => ({
            id: v.id,
            size: v.option1,
            colour: v.option2,
            priceAmount: v.priceAmount,
            compareAtAmount: v.compareAtAmount,
            inStock: inStock.get(v.id) ?? false,
          })),
      })),
    };
  });
}
