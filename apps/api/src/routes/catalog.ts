import type { FastifyInstance } from 'fastify';
import { db, schema } from '@store/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { loadFeatureFlags } from '../lib/feature-flags';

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
    const vars = await db
      .select({ productId: schema.variants.productId, priceAmount: schema.variants.priceAmount, compareAtAmount: schema.variants.compareAtAmount })
      .from(schema.variants)
      .where(and(inArray(schema.variants.productId, ids), eq(schema.variants.isActive, true)));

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
  /**
   * Store-wide feature switches ({ cod: false, ... }), so the storefront can hide what the store
   * doesn't offer. Not secret. The API enforces every flag itself; this is only for display.
   */
  app.get('/v1/features', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=30, s-maxage=60');
    return { features: await loadFeatureFlags() };
  });

  app.get('/v1/catalog/stock', async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const rows = await db
      .select({
        variantId: schema.variants.id,
        available: sql<number>`COALESCE(SUM(${schema.inventoryLevels.available}), 0)::int`,
      })
      .from(schema.variants)
      // Only sellable variants of published products: a draft's variant ids stay private.
      .innerJoin(schema.products, and(eq(schema.products.id, schema.variants.productId), eq(schema.products.status, 'active')))
      .leftJoin(schema.inventoryLevels, eq(schema.inventoryLevels.variantId, schema.variants.id))
      .where(eq(schema.variants.isActive, true))
      .groupBy(schema.variants.id);
    const variants: Record<string, boolean> = {};
    for (const r of rows) variants[r.variantId] = r.available > 0;
    reply.header('cache-control', 'public, max-age=30, s-maxage=60');
    return { variants };
  });

  /**
   * PDP: one ACTIVE product with its active variants and media. Fields are listed explicitly: this
   * route is public and connects as the table owner (no RLS), so `select()` would hand out drafts and
   * every back-office column (cost price, stock planning, HSN, parcel sizes) as soon as a migration
   * adds one. Keep this list in step with the anon column grants on variants in 03_hardening.sql.
   */
  app.get<{ Params: { handle: string } }>('/v1/products/:handle', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const p = schema.products;
    const [product] = await db
      .select({
        id: p.id,
        title: p.title,
        handle: p.handle,
        description: p.description,
        productType: p.productType,
        vendor: p.vendor,
        category: p.category,
        tags: p.tags,
        seoTitle: p.seoTitle,
        seoDescription: p.seoDescription,
        taxRateBps: p.taxRateBps,
        rxRequired: p.rxRequired,
        publishedAt: p.publishedAt,
        updatedAt: p.updatedAt,
      })
      .from(p)
      .where(and(eq(p.handle, req.params.handle), eq(p.status, 'active')))
      .limit(1);
    if (!product) return reply.code(404).send({ error: 'not found' });

    const v = schema.variants;
    const m = schema.productMedia;
    // Variants and media both hang off the product id alone: one round trip, not two in sequence.
    const [variants, media] = await Promise.all([
      db
        .select({
          id: v.id,
          sku: v.sku,
          priceAmount: v.priceAmount,
          compareAtAmount: v.compareAtAmount,
          option1: v.option1,
          option2: v.option2,
          option3: v.option3,
          position: v.position,
        })
        .from(v)
        .where(and(eq(v.productId, product.id), eq(v.isActive, true)))
        .orderBy(asc(v.position)),
      db
        .select({ id: m.id, variantId: m.variantId, color: m.color, storagePath: m.storagePath, alt: m.alt, width: m.width, height: m.height, position: m.position })
        .from(m)
        .where(eq(m.productId, product.id))
        .orderBy(asc(m.position)),
    ]);
    return { ...product, variants, media };
  });
}
