import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Load the monorepo-root .env BEFORE importing anything that reads env.
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import * as schema from './schema';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL not set — fill it in root .env first.');
  process.exit(1);
}

const client = postgres(DATABASE_URL, { prepare: false });
const db = drizzle(client, { schema });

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

async function main() {
  const already = await db.select().from(schema.products).limit(1);
  if (already.length) {
    console.log('Catalog already seeded — skipping.');
    return;
  }
  console.log('Seeding reference data + demo catalog…');

  // Location
  const [loc] = await db
    .insert(schema.locations)
    .values({ name: 'Amrit Nagar, Jagamara', isDefault: true })
    .returning();

  // Shipping rate (Economy, free on prepaid)
  await db.insert(schema.shippingRates).values({
    name: 'Economy',
    conditions: { type: 'weight', description: '0.5kg base' },
    rateAmount: 19900,
    freePrepaid: true,
  });

  // Discount presets
  await db.insert(schema.discounts).values([
    { title: 'Free Delivery', method: 'automatic', type: 'free_shipping', combinesWith: { product: false, order: false, shipping: false } },
    // percentage value is basis points (1000 = 10%) per Backend §4.7
    { title: 'Instant 10% Prepaid', method: 'automatic', type: 'percentage', value: 1000, prepaidOnly: true },
    { title: 'INSTANT100', code: 'INSTANT100', method: 'code', type: 'fixed_amount', value: 10000 },
  ]);

  // Store settings
  await db.insert(schema.settings).values([
    { key: 'store', value: { name: process.env.BRAND_NAME?.trim() || 'Store', currency: 'INR', country: 'IN' } },
    { key: 'cod', value: { enabled: true, minOrderAmount: 20000, maxOrderAmount: 500000, advanceAmount: 20000 } },
    { key: 'tax', value: { inclusive: true, gstRate: 5 } },
  ]);

  // Collections
  const collectionId: Record<string, string> = {};
  for (const c of COLLECTIONS) {
    const [row] = await db
      .insert(schema.collections)
      .values({ title: c.title, handle: c.handle, publishedAt: new Date() })
      .returning();
    collectionId[c.handle] = row.id;
  }

  // Products + variants + inventory + collection membership
  for (const p of PRODUCTS) {
    const [product] = await db
      .insert(schema.products)
      .values({
        title: p.title,
        handle: p.handle,
        status: 'active',
        description: 'Demo product. Replace with your own catalogue from the admin.',
        publishedAt: new Date(),
      })
      .returning();

    await db.insert(schema.productOptions).values([{ productId: product.id, name: 'Option', position: 0 }]);

    for (let i = 0; i < VARIANT_VALUES.length; i++) {
      const [variant] = await db
        .insert(schema.variants)
        .values({
          productId: product.id,
          sku: `${p.handle}-${VARIANT_VALUES[i]}`.toUpperCase(),
          priceAmount: p.price,
          compareAtAmount: p.compareAt ?? null,
          option1: VARIANT_VALUES[i],
          position: i,
        })
        .returning();

      await db.insert(schema.inventoryLevels).values({
        variantId: variant.id,
        locationId: loc.id,
        available: 10,
        onHand: 10,
      });
    }

    for (const handle of p.collections) {
      await db
        .insert(schema.collectionProducts)
        .values({ collectionId: collectionId[handle]!, productId: product.id })
        .onConflictDoNothing();
    }
  }

  console.log(`Seeded ${PRODUCTS.length} products, ${COLLECTIONS.length} collections, reference data.`);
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
