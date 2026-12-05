import type { FastifyInstance } from 'fastify';
import { db, schema } from '@store/db';
import { eq, inArray, sql } from 'drizzle-orm';

/** Public catalog endpoints (read-only). Storefront may also read Supabase directly via RLS. */
export async function catalogRoutes(app: FastifyInstance) {
  // PLP: active products with min price + sale flag.
  app.get('/v1/products', async () => {
    if (!db) return [];
    const prods = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.status, 'active'))
      .limit(50);
    if (!prods.length) return [];

    const ids = prods.map((p) => p.id);
    const vars = await db.select().from(schema.variants).where(inArray(schema.variants.productId, ids));

    return prods.map((p) => {
      const pv = vars.filter((v) => v.productId === p.id);
      const priceAmount = pv.length ? Math.min(...pv.map((v) => v.priceAmount)) : 0;
      const compareAtAmount = pv.map((v) => v.compareAtAmount).find((n): n is number => !!n) ?? null;
      return {
        handle: p.handle,
        title: p.title,
        productType: p.productType,
        priceAmount,
        compareAtAmount,
      };
    });
  });

  /**
   * Which variants can be bought right now, as booleans only — never counts. The storefront's
   * structured data and the Merchant Center feed need an honest in-stock/out-of-stock signal, and
   * `inventory_levels` is staff-only under RLS so the anon client cannot read it. A variant with
   * no inventory row has nothing to sell, the same rule the cart and checkout apply.
   */
  app.get('/v1/catalog/stock', async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const rows = await db
      .select({
        variantId: schema.variants.id,
        available: sql<number>`COALESCE(SUM(${schema.inventoryLevels.available}), 0)::int`,
      })
      .from(schema.variants)
      .leftJoin(schema.inventoryLevels, eq(schema.inventoryLevels.variantId, schema.variants.id))
      .where(eq(schema.variants.isActive, true))
      .groupBy(schema.variants.id);
    const variants: Record<string, boolean> = {};
    for (const r of rows) variants[r.variantId] = r.available > 0;
    reply.header('cache-control', 'public, max-age=30, s-maxage=60');
    return { variants };
  });

  // PDP: a single product with variants + media.
  app.get<{ Params: { handle: string } }>('/v1/products/:handle', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.handle, req.params.handle))
      .limit(1);
    if (!product) return reply.code(404).send({ error: 'not found' });

    const variants = await db.select().from(schema.variants).where(eq(schema.variants.productId, product.id));
    const media = await db.select().from(schema.productMedia).where(eq(schema.productMedia.productId, product.id));
    return { ...product, variants, media };
  });
}
