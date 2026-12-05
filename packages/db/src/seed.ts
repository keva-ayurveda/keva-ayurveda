import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Load the monorepo-root .env BEFORE importing anything that reads env.
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { desc, eq } from 'drizzle-orm';
import * as schema from './schema';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL not set — fill it in root .env first.');
  process.exit(1);
}

const client = postgres(DATABASE_URL, { prepare: false });
const db = drizzle(client, { schema });
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const COLLECTIONS = [
  { handle: 'featured', title: 'Featured' },
  { handle: 'new-arrivals', title: 'New Arrivals' },
  { handle: 'sale', title: 'Sale' },
];

// Neutral demo catalogue. price in paise (₹999 = 99900). Replace with the client's products via the admin.
const PRODUCTS = [
  { title: 'Demo Product 1', handle: 'demo-product-1', price: 99900, compareAt: 129900, collections: ['featured', 'sale'] },
  { title: 'Demo Product 2', handle: 'demo-product-2', price: 99900, collections: ['featured', 'new-arrivals'] },
  { title: 'Demo Product 3', handle: 'demo-product-3', price: 79900, collections: ['featured'] },
  { title: 'Demo Product 4', handle: 'demo-product-4', price: 79900, compareAt: 99900, collections: ['new-arrivals', 'sale'] },
  { title: 'Demo Product 5', handle: 'demo-product-5', price: 149900, collections: ['featured', 'new-arrivals'] },
  { title: 'Demo Product 6', handle: 'demo-product-6', price: 49900, collections: ['new-arrivals'] },
];
// Each demo product has two variants on a single option axis.
const VARIANT_VALUES = ['Standard', 'Large'];
const OPENING_UNITS = 10;

/** The batch-tracked demo product (docs/store-operations.md §1, "Batches"). */
const BATCH_DEMO_HANDLE = 'demo-batch-product';

const DAY_MS = 86_400_000;

/** A store calendar date (Asia/Kolkata, as the API counts days) `offsetDays` from today. */
function storeDate(offsetDays = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS);

function one<T>(rows: T[], what: string): T {
  const row = rows[0];
  if (!row) throw new Error(`seed: ${what} insert returned nothing`);
  return row;
}

/**
 * One 'receive' movement, so the ledger replays to the opening levels (lib/inventory.ts writes
 * these at runtime; the seed writes tables directly because packages cannot import apps).
 */
async function openingReceipt(
  tx: Tx,
  m: { variantId: string; locationId: string; batchId?: string | null; units: number; at?: Date },
) {
  await tx.insert(schema.inventoryMovements).values({
    variantId: m.variantId,
    locationId: m.locationId,
    batchId: m.batchId ?? null,
    kind: 'receive',
    quantity: m.units,
    deltaOnHand: m.units,
    deltaAvailable: m.units,
    referenceType: 'system',
    note: 'Opening stock (demo seed)',
    createdAt: m.at ?? new Date(),
  });
}

async function seedCatalog() {
  await db.transaction(async (tx) => {
    // Locations: the default one holds the catalogue; the second shows multi-location stock.
    const main = one(
      await tx.insert(schema.locations).values({ name: 'Main warehouse', code: 'MAIN', isDefault: true }).returning(),
      'location',
    );

    await tx.insert(schema.shippingRates).values({
      name: 'Economy',
      conditions: { type: 'weight', description: '0.5kg base' },
      rateAmount: 19900,
      freePrepaid: true,
    });

    await tx.insert(schema.discounts).values([
      { title: 'Free Delivery', method: 'automatic', type: 'free_shipping', combinesWith: { product: false, order: false, shipping: false } },
      // percentage value is basis points (1000 = 10%) per Backend §4.7
      { title: 'Instant 10% Prepaid', method: 'automatic', type: 'percentage', value: 1000, prepaidOnly: true },
      { title: 'INSTANT100', code: 'INSTANT100', method: 'code', type: 'fixed_amount', value: 10000 },
    ]);

    await tx.insert(schema.settings).values([
      { key: 'store', value: { name: process.env.BRAND_NAME?.trim() || 'Store', currency: 'INR', country: 'IN' } },
      { key: 'cod', value: { enabled: true, minOrderAmount: 20000, maxOrderAmount: 500000, advanceAmount: 20000 } },
      { key: 'tax', value: { inclusive: true, gstRate: 5 } },
    ]);

    const collectionId: Record<string, string> = {};
    for (const c of COLLECTIONS) {
      const row = one(
        await tx.insert(schema.collections).values({ title: c.title, handle: c.handle, publishedAt: new Date() }).returning(),
        'collection',
      );
      collectionId[c.handle] = row.id;
    }

    for (const p of PRODUCTS) {
      const product = one(
        await tx
          .insert(schema.products)
          .values({
            title: p.title,
            handle: p.handle,
            status: 'active',
            description: 'Demo product. Replace with your own catalogue from the admin.',
            publishedAt: new Date(),
          })
          .returning(),
        'product',
      );

      await tx.insert(schema.productOptions).values([{ productId: product.id, name: 'Option', position: 0 }]);

      for (let i = 0; i < VARIANT_VALUES.length; i++) {
        const variant = one(
          await tx
            .insert(schema.variants)
            .values({
              productId: product.id,
              sku: `${p.handle}-${VARIANT_VALUES[i]}`.toUpperCase(),
              priceAmount: p.price,
              compareAtAmount: p.compareAt ?? null,
              option1: VARIANT_VALUES[i],
              position: i,
              costAmount: Math.round(p.price * 0.4),
            })
            .returning(),
          'variant',
        );

        await tx.insert(schema.inventoryLevels).values({
          variantId: variant.id,
          locationId: main.id,
          available: OPENING_UNITS,
          onHand: OPENING_UNITS,
        });
        await openingReceipt(tx, { variantId: variant.id, locationId: main.id, units: OPENING_UNITS });
      }

      for (const handle of p.collections) {
        await tx
          .insert(schema.collectionProducts)
          .values({ collectionId: collectionId[handle]!, productId: product.id })
          .onConflictDoNothing();
      }
    }
  });
  console.log(`Seeded ${PRODUCTS.length} products, ${COLLECTIONS.length} collections, reference data.`);
}

/**
 * Inventory demo, added to a seeded store once (skipped when the batch demo product exists):
 * inventory settings, a second location holding a few units, and a batch-tracked variant with
 * three lots at the default location: one expiring within 30 days, one already expired (moved to
 * unavailable by an 'expire' movement), one with a long shelf life. Levels satisfy
 * available = on_hand − committed − unavailable, the lots add up to on hand, and the movements
 * replay to the levels.
 */
async function seedInventoryDemo() {
  const [existing] = await db
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(eq(schema.products.handle, BATCH_DEMO_HANDLE))
    .limit(1);
  if (existing) {
    console.log('Inventory demo already seeded — skipping.');
    return;
  }

  await db.transaction(async (tx) => {
    await tx
      .insert(schema.settings)
      .values({
        key: 'inventory',
        value: { lowStockThreshold: 5, reservationMinutes: 15, expiryWarningDays: 90, minShelfLifeDays: 0, requireExpiryForBatches: true },
      })
      .onConflictDoNothing();

    const [main] = await tx
      .select()
      .from(schema.locations)
      .orderBy(desc(schema.locations.isDefault), schema.locations.createdAt)
      .limit(1);
    if (!main) throw new Error('seed: no location to hold the inventory demo');

    const [secondExisting] = await tx.select().from(schema.locations).where(eq(schema.locations.code, 'SECOND')).limit(1);
    const second =
      secondExisting ??
      one(
        await tx
          .insert(schema.locations)
          .values({ name: 'Second location', code: 'SECOND', address: { city: 'Demo city' } })
          .returning(),
        'second location',
      );

    // A few units of the first demo variant at the second location.
    const [firstVariant] = await tx
      .select({ id: schema.variants.id })
      .from(schema.variants)
      .where(eq(schema.variants.sku, `${PRODUCTS[0]!.handle}-${VARIANT_VALUES[0]}`.toUpperCase()))
      .limit(1);
    if (firstVariant) {
      await tx.insert(schema.inventoryLevels).values({ variantId: firstVariant.id, locationId: second.id, available: 4, onHand: 4 });
      await openingReceipt(tx, { variantId: firstVariant.id, locationId: second.id, units: 4 });
    }

    // The batch-tracked product: one variant, sold first-expiry first-out.
    const product = one(
      await tx
        .insert(schema.products)
        .values({
          title: 'Demo Batch Product',
          handle: BATCH_DEMO_HANDLE,
          status: 'active',
          description: 'Demo product with lot numbers and expiry dates. Replace with your own catalogue.',
          publishedAt: new Date(),
        })
        .returning(),
      'batch product',
    );
    await tx.insert(schema.productOptions).values([{ productId: product.id, name: 'Option', position: 0 }]);
    const variant = one(
      await tx
        .insert(schema.variants)
        .values({
          productId: product.id,
          sku: 'DEMO-BATCH',
          priceAmount: 29900,
          costAmount: 12000,
          option1: 'Standard',
          trackBatches: true,
          lowStockThreshold: 8,
        })
        .returning(),
      'batch variant',
    );

    const lots = [
      { batchNumber: 'LOT-SOON', mfgDate: storeDate(-340), expiryDate: storeDate(20), quantity: 6, receivedDaysAgo: 120 },
      { batchNumber: 'LOT-EXPIRED', mfgDate: storeDate(-400), expiryDate: storeDate(-10), quantity: 4, receivedDaysAgo: 200 },
      { batchNumber: 'LOT-FRESH', mfgDate: storeDate(-30), expiryDate: storeDate(400), quantity: 12, receivedDaysAgo: 20 },
    ];
    let onHand = 0;
    let unavailable = 0;
    for (const l of lots) {
      const expired = l.expiryDate < storeDate();
      const lot = one(
        await tx
          .insert(schema.inventoryBatches)
          .values({
            variantId: variant.id,
            locationId: main.id,
            batchNumber: l.batchNumber,
            mfgDate: l.mfgDate,
            expiryDate: l.expiryDate,
            quantity: l.quantity,
            unitCostAmount: 12000,
            supplier: 'Demo supplier',
            receivedAt: daysAgo(l.receivedDaysAgo),
            expiredAt: expired ? daysAgo(9) : null,
          })
          .returning(),
        'lot',
      );
      await openingReceipt(tx, {
        variantId: variant.id,
        locationId: main.id,
        batchId: lot.id,
        units: l.quantity,
        at: daysAgo(l.receivedDaysAgo),
      });
      onHand += l.quantity;
      if (expired) {
        // What the batch-expiry job does: the lot's units move from available to unavailable.
        await tx.insert(schema.inventoryMovements).values({
          variantId: variant.id,
          locationId: main.id,
          batchId: lot.id,
          kind: 'expire',
          quantity: l.quantity,
          deltaAvailable: -l.quantity,
          deltaUnavailable: l.quantity,
          referenceType: 'system',
          createdAt: daysAgo(9),
        });
        unavailable += l.quantity;
      }
    }
    await tx.insert(schema.inventoryLevels).values({
      variantId: variant.id,
      locationId: main.id,
      onHand,
      unavailable,
      committed: 0,
      available: onHand - unavailable,
    });
  });
  console.log('Seeded inventory demo: second location, batch-tracked variant DEMO-BATCH with 3 lots.');
}

async function main() {
  const already = await db.select().from(schema.products).limit(1);
  if (already.length) {
    console.log('Catalog already seeded — skipping.');
  } else {
    console.log('Seeding reference data + demo catalog…');
    await seedCatalog();
  }
  await seedInventoryDemo();
}

main()
  .then(async () => {
    await client.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error(err);
    await client.end();
    process.exit(1);
  });
