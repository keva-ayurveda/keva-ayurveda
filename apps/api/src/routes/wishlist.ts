import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requireAuth } from '../lib/auth';

function userIdOf(req: FastifyRequest): string {
  return (req as FastifyRequest & { userId?: string }).userId!;
}

const addSchema = z.object({ productId: z.string().uuid() });

/**
 * Wishlist item enriched with just enough catalog data to render a product card,
 * so the storefront doesn't have to fan out a query per saved product.
 * Prices are integer paise, matching the rest of the catalog.
 */
interface WishlistEntry {
  id: string;
  productId: string;
  createdAt: Date;
  handle: string;
  title: string;
  priceAmount: number;
  compareAtAmount: number | null;
  imagePath: string | null;
  available: boolean;
}

export async function wishlistRoutes(app: FastifyInstance) {
  app.register(async (customer) => {
    customer.addHook('preHandler', requireAuth);

    customer.get('/v1/account/wishlist', async (req) => {
      if (!db) return [];
      const saved = await db
        .select({
          id: schema.wishlistItems.id,
          productId: schema.wishlistItems.productId,
          createdAt: schema.wishlistItems.createdAt,
        })
        .from(schema.wishlistItems)
        .where(eq(schema.wishlistItems.customerId, userIdOf(req)))
        .orderBy(desc(schema.wishlistItems.createdAt));
      if (!saved.length) return [];

      const ids = saved.map((s) => s.productId);
      const [products, variants, media] = await Promise.all([
        db.select().from(schema.products).where(inArray(schema.products.id, ids)),
        db.select().from(schema.variants).where(inArray(schema.variants.productId, ids)),
        db.select().from(schema.productMedia).where(inArray(schema.productMedia.productId, ids)),
      ]);

      const byId = new Map(products.map((p) => [p.id, p]));
      const entries: WishlistEntry[] = [];
      for (const row of saved) {
        const p = byId.get(row.productId);
        if (!p) continue; // product hard-deleted; the FK cascade normally prevents this
        const prices = variants
          .filter((v) => v.productId === p.id && v.priceAmount > 0)
          .map((v) => v.priceAmount);
        const compares = variants
          .filter((v) => v.productId === p.id && v.compareAtAmount)
          .map((v) => v.compareAtAmount as number);
        const shot = media
          .filter((m) => m.productId === p.id)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0];
        entries.push({
          id: row.id,
          productId: row.productId,
          createdAt: row.createdAt,
          handle: p.handle,
          title: p.title,
          priceAmount: prices.length ? Math.min(...prices) : 0,
          compareAtAmount: compares.length ? Math.max(...compares) : null,
          imagePath: shot?.storagePath ?? null,
          // Archived/draft products stay in the list but render as unavailable,
          // rather than silently vanishing from the customer's saved items.
          available: p.status === 'active',
        });
      }
      return entries;
    });

    customer.post('/v1/account/wishlist', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const body = addSchema.safeParse(req.body);
      if (!body.success) {
        return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
      }
      const [product] = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(eq(schema.products.id, body.data.productId))
        .limit(1);
      if (!product) return reply.code(404).send({ error: 'not found' });

      // Saving twice is a no-op rather than a 409 — the heart toggle can fire
      // from two tabs and the unique constraint would otherwise error.
      const [row] = await db
        .insert(schema.wishlistItems)
        .values({ customerId: userIdOf(req), productId: body.data.productId })
        .onConflictDoNothing()
        .returning();
      if (row) return reply.code(201).send(row);

      const [existing] = await db
        .select()
        .from(schema.wishlistItems)
        .where(
          and(
            eq(schema.wishlistItems.customerId, userIdOf(req)),
            eq(schema.wishlistItems.productId, body.data.productId),
          ),
        )
        .limit(1);
      return reply.code(200).send(existing);
    });

    customer.delete<{ Params: { productId: string } }>(
      '/v1/account/wishlist/:productId',
      async (req, reply) => {
        if (!db) return reply.code(503).send({ error: 'database not configured' });
        // The API connects as the table owner, so RLS does not apply here —
        // scoping the delete by customer_id is what enforces ownership.
        await db
          .delete(schema.wishlistItems)
          .where(
            and(
              eq(schema.wishlistItems.productId, req.params.productId),
              eq(schema.wishlistItems.customerId, userIdOf(req)),
            ),
          );
        return reply.code(204).send();
      },
    );
  });
}
