/**
 * Database side of the WooCommerce import: read the rows a plan is compared with, and write a
 * plan's operations. Every product is written in its own transaction, re-planned there against
 * rows read under a lock, so the apply never acts on a stale dry run.
 */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../schema';
import { executeCollectionOps, executeProductOps, type RowWriter } from './apply';
import { planCollection, planProduct, type PlanOptions, type ProductPlan } from './plan';
import type { ExistingCollection, ExistingProduct, ExistingState, MappedCatalogue, MappedProduct } from './types';

export type ImportDb = PostgresJsDatabase<typeof schema>;
export type ImportTx = Parameters<Parameters<ImportDb['transaction']>[0]>[0];

/** Columns a new variant gets from the store's catalogue profile (weight and parcel drive carrier billing). */
export interface VariantDefaults {
  weightGrams: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
  trackBatches: boolean;
}

export interface ExistingQuery {
  handles: string[];
  skus: string[];
  collectionHandles: string[];
  /** Lock the matched product rows until the transaction ends (apply path). */
  lock?: boolean;
}

/** Read the products and collections an import would touch. */
export async function loadExistingState(tx: ImportTx, q: ExistingQuery): Promise<ExistingState> {
  const ids = new Set<string>();
  if (q.handles.length) {
    const rows = await tx.select({ id: schema.products.id }).from(schema.products).where(inArray(schema.products.handle, q.handles));
    for (const r of rows) ids.add(r.id);
  }
  const skus = [...new Set(q.skus.map((s) => s.toLowerCase()).filter(Boolean))];
  if (skus.length) {
    const rows = await tx
      .select({ productId: schema.variants.productId })
      .from(schema.variants)
      .where(inArray(sql`lower(${schema.variants.sku})`, skus));
    for (const r of rows) ids.add(r.productId);
  }

  const products: ExistingProduct[] = [];
  if (ids.size) {
    const idList = [...ids];
    if (q.lock) await tx.select({ id: schema.products.id }).from(schema.products).where(inArray(schema.products.id, idList)).for('update');
    // Sequential on purpose: one connection per transaction.
    const rows = await tx.select().from(schema.products).where(inArray(schema.products.id, idList));
    const options = await tx
      .select({ productId: schema.productOptions.productId, name: schema.productOptions.name })
      .from(schema.productOptions)
      .where(inArray(schema.productOptions.productId, idList))
      .orderBy(asc(schema.productOptions.position));
    const variants = await tx
      .select()
      .from(schema.variants)
      .where(inArray(schema.variants.productId, idList))
      .orderBy(asc(schema.variants.position));
    const media = await tx
      .select({ productId: schema.productMedia.productId, url: schema.productMedia.storagePath })
      .from(schema.productMedia)
      .where(inArray(schema.productMedia.productId, idList))
      .orderBy(asc(schema.productMedia.position));
    const links = await tx
      .select({ productId: schema.collectionProducts.productId, handle: schema.collections.handle })
      .from(schema.collectionProducts)
      .innerJoin(schema.collections, eq(schema.collections.id, schema.collectionProducts.collectionId))
      .where(inArray(schema.collectionProducts.productId, idList));
    const metas = await tx
      .select()
      .from(schema.productMetafields)
      .where(and(inArray(schema.productMetafields.productId, idList), inArray(schema.productMetafields.namespace, ['import', 'attributes'])));
    for (const p of rows) {
      products.push({
        id: p.id,
        handle: p.handle,
        title: p.title,
        description: p.description,
        seoDescription: p.seoDescription,
        vendor: p.vendor,
        status: p.status,
        tags: p.tags ?? [],
        hasPublishedAt: p.publishedAt !== null,
        options: options.filter((o) => o.productId === p.id).map((o) => o.name),
        variants: variants
          .filter((v) => v.productId === p.id)
          .map((v) => ({
            id: v.id,
            sku: v.sku,
            priceAmount: v.priceAmount,
            compareAtAmount: v.compareAtAmount,
            option1: v.option1,
            option2: v.option2,
            option3: v.option3,
          })),
        mediaUrls: media.filter((m) => m.productId === p.id).map((m) => m.url),
        collectionHandles: links.filter((l) => l.productId === p.id).map((l) => l.handle),
        metafields: Object.fromEntries(metas.filter((m) => m.productId === p.id).map((m) => [`${m.namespace}/${m.key}`, m.value])),
      });
    }
  }

  const collections: ExistingCollection[] = [];
  if (q.collectionHandles.length) {
    const rows = await tx.select().from(schema.collections).where(inArray(schema.collections.handle, q.collectionHandles));
    for (const c of rows) {
      collections.push({
        id: c.id,
        handle: c.handle,
        title: c.title,
        description: c.description,
        imagePath: c.imagePath,
        hasPublishedAt: c.publishedAt !== null,
      });
    }
  }
  return { products, collections };
}

export function queryFor(catalogue: { products: MappedProduct[]; collections: { handle: string }[] }): ExistingQuery {
  return {
    handles: catalogue.products.map((p) => p.handle),
    skus: catalogue.products.flatMap((p) => p.variants.map((v) => v.sku ?? '')).filter(Boolean),
    collectionHandles: catalogue.collections.map((c) => c.handle),
  };
}

/** The location new stock rows go to: the default active one, else the oldest active one. */
export async function stockLocationId(tx: ImportTx): Promise<string | null> {
  const [loc] = await tx
    .select({ id: schema.locations.id })
    .from(schema.locations)
    .where(eq(schema.locations.isActive, true))
    .orderBy(desc(schema.locations.isDefault), asc(schema.locations.createdAt))
    .limit(1);
  return loc?.id ?? null;
}

export function drizzleWriter(tx: ImportTx, ctx: { locationId: string | null; variantDefaults: VariantDefaults; now: Date }): RowWriter {
  const { now } = ctx;
  return {
    async insertCollection(handle, values, publish) {
      const [row] = await tx
        .insert(schema.collections)
        .values({ handle, ...values, type: 'manual', publishedAt: publish ? now : null })
        .returning({ id: schema.collections.id });
      if (!row) throw new Error(`could not create collection ${handle}`);
      return row.id;
    },
    async updateCollection(id, set, publish) {
      const patch = { ...set, ...(publish ? { publishedAt: now } : {}) };
      if (Object.keys(patch).length) await tx.update(schema.collections).set(patch).where(eq(schema.collections.id, id));
    },
    async collectionIdByHandle(handle) {
      const [row] = await tx.select({ id: schema.collections.id }).from(schema.collections).where(eq(schema.collections.handle, handle)).limit(1);
      return row?.id ?? null;
    },
    async insertProduct(values, publish) {
      const [row] = await tx
        .insert(schema.products)
        .values({ ...values, publishedAt: publish ? now : null })
        .returning({ id: schema.products.id });
      if (!row) throw new Error(`could not create product ${values.handle}`);
      return row.id;
    },
    async updateProduct(id, set, publish) {
      await tx
        .update(schema.products)
        .set({ ...set, updatedAt: now, ...(publish ? { publishedAt: now } : {}) })
        .where(eq(schema.products.id, id));
    },
    async insertOption(productId, name, position) {
      await tx.insert(schema.productOptions).values({ productId, name, position });
    },
    async insertVariant(productId, values) {
      const d = ctx.variantDefaults;
      const [row] = await tx
        .insert(schema.variants)
        .values({
          productId,
          ...values,
          weightGrams: d.weightGrams,
          lengthCm: d.lengthCm,
          breadthCm: d.breadthCm,
          heightCm: d.heightCm,
          trackBatches: d.trackBatches,
        })
        .returning({ id: schema.variants.id });
      if (!row) throw new Error('could not create variant');
      return row.id;
    },
    async updateVariant(id, set) {
      if (Object.keys(set).length) await tx.update(schema.variants).set(set).where(eq(schema.variants.id, id));
    },
    async ensureStockRow(variantId) {
      if (!ctx.locationId) return;
      await tx
        .insert(schema.inventoryLevels)
        .values({ variantId, locationId: ctx.locationId })
        .onConflictDoNothing({ target: [schema.inventoryLevels.variantId, schema.inventoryLevels.locationId] });
    },
    async insertMedia(productId, variantId, url, alt, position) {
      await tx.insert(schema.productMedia).values({ productId, variantId, storagePath: url, alt, position });
    },
    async upsertMetafield(productId, namespace, key, value) {
      await tx
        .insert(schema.productMetafields)
        .values({ productId, namespace, key, value })
        .onConflictDoUpdate({
          target: [schema.productMetafields.productId, schema.productMetafields.namespace, schema.productMetafields.key],
          set: { value },
        });
    },
    async linkCollection(collectionId, productId, position) {
      await tx.insert(schema.collectionProducts).values({ collectionId, productId, position }).onConflictDoNothing();
    },
    async audit(action, entity, entityId, data) {
      await tx.insert(schema.auditLog).values({
        staffId: null,
        action,
        entity,
        entityId,
        data: { ...(data as Record<string, unknown>), actor: 'cli:import-woocommerce', outcome: 'success' },
      });
    },
  };
}

export interface ApplyResult {
  collections: { written: number };
  products: { created: number; updated: number; unchanged: number; skipped: number; failed: { handle: string; error: string }[] };
  stockLocation: string | null;
}

/**
 * Write the catalogue. Collections first (one transaction), then one transaction per product.
 * A product that fails is rolled back and reported; the others still import. Nothing is deleted.
 */
export async function applyCatalogue(
  db: ImportDb,
  catalogue: MappedCatalogue,
  opts: PlanOptions & { variantDefaults: VariantDefaults; log?: (m: string) => void },
): Promise<ApplyResult> {
  const log = opts.log ?? (() => {});
  const now = new Date();
  const result: ApplyResult = {
    collections: { written: 0 },
    products: { created: 0, updated: 0, unchanged: 0, skipped: 0, failed: [] },
    stockLocation: null,
  };

  result.collections.written = await db.transaction(async (tx) => {
    result.stockLocation = await stockLocationId(tx);
    const state = await loadExistingState(tx, { handles: [], skus: [], collectionHandles: catalogue.collections.map((c) => c.handle) });
    const w = drizzleWriter(tx, { locationId: result.stockLocation, variantDefaults: opts.variantDefaults, now });
    let n = 0;
    for (const c of catalogue.collections) n += await executeCollectionOps(planCollection(c, state, opts).ops, w);
    return n;
  });
  if (!result.stockLocation) log('No active location: stock rows were not created. Add a location, then import stock.');

  for (const p of catalogue.products) {
    try {
      const plan: ProductPlan = await db.transaction(async (tx) => {
        const state = await loadExistingState(tx, { ...queryFor({ products: [p], collections: [] }), lock: true });
        const fresh = planProduct(p, state, opts);
        if (fresh.action !== 'skip') {
          await executeProductOps(fresh, drizzleWriter(tx, { locationId: result.stockLocation, variantDefaults: opts.variantDefaults, now }));
        }
        return fresh;
      });
      if (plan.action === 'create') result.products.created++;
      else if (plan.action === 'update') result.products.updated++;
      else if (plan.reason === 'unchanged') result.products.unchanged++;
      else result.products.skipped++;
      const verb = plan.action === 'skip' ? (plan.reason === 'unchanged' ? 'unchanged' : `skipped (${plan.reason})`) : `${plan.action}d`;
      log(`${verb}: ${plan.handle}`);
    } catch (err) {
      result.products.failed.push({ handle: p.handle, error: (err as Error).message });
      log(`FAILED ${p.handle}: ${(err as Error).message}`);
    }
  }
  return result;
}
