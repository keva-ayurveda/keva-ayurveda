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
  { handle: 'men', title: 'Men' },
  { handle: 'oversize', title: 'Oversize' },
  { handle: 'regular-fit', title: 'Regular Fit' },
  { handle: 'polo', title: 'Polo' },
  { handle: 'sale', title: 'Sale' },
];

// price in paise (₹949 = 94900). colour + collections drive variants/membership.
const PRODUCTS = [
  { title: 'CARIBOUELK Hanuman Printed Oversized T-Shirt', handle: 'hanuman-oversized', type: 'T-Shirt', price: 94900, compareAt: 129900, colour: 'Beige', collections: ['men', 'oversize', 'sale'] },
  { title: 'CARIBOUELK Anime Printed Oversized T-Shirt', handle: 'anime-oversized', type: 'T-Shirt', price: 94900, colour: 'Grey', collections: ['men', 'oversize'] },
  { title: "CARIBOUELK Men's Reality Check Regular Fit T-Shirt", handle: 'reality-check-regular', type: 'T-Shirt', price: 84900, colour: 'Black', collections: ['men', 'regular-fit'] },
  { title: "CARIBOUELK Men's Never Give-Up Regular Fit T-Shirt", handle: 'never-give-up-regular', type: 'T-Shirt', price: 84900, compareAt: 109900, colour: 'White', collections: ['men', 'regular-fit', 'sale'] },
  { title: "CARIBOUELK Men's Premium Cotton Polo T-Shirt", handle: 'premium-polo', type: 'Polo', price: 109900, colour: 'Navy', collections: ['men', 'polo'] },
  { title: 'CARIBOUELK Devil Mask Printed Oversized T-Shirt', handle: 'devil-mask-oversized', type: 'T-Shirt', price: 94900, colour: 'Black', collections: ['men', 'oversize'] },
  { title: 'CARIBOUELK Dragon Printed Oversized T-Shirt', handle: 'dragon-oversized', type: 'T-Shirt', price: 94900, colour: 'Beige', collections: ['men', 'oversize'] },
  { title: "CARIBOUELK Men's Focus Regular Fit T-Shirt", handle: 'focus-regular', type: 'T-Shirt', price: 84900, colour: 'Grey', collections: ['men', 'regular-fit'] },
];
const SIZES = ['S', 'M', 'L', 'XL'];

async function main() {
  const already = await db.select().from(schema.products).limit(1);
  if (already.length) {
    console.log('Catalog already seeded — skipping.');
    return;
  }
  console.log('Seeding CARIBOUELK reference data + demo catalog…');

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
    { key: 'store', value: { name: 'CARIBOUELK', currency: 'INR', country: 'IN' } },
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
        productType: p.type,
        category: 'T-Shirts in Clothing Tops',
        status: 'active',
        description: '240 GSM premium cotton. Soft, breathable, double-stitched. Machine wash cold.',
        publishedAt: new Date(),
      })
      .returning();

    await db.insert(schema.productOptions).values([
      { productId: product.id, name: 'Size', position: 0 },
      { productId: product.id, name: 'Colour', position: 1 },
    ]);

    for (let i = 0; i < SIZES.length; i++) {
      const [variant] = await db
        .insert(schema.variants)
        .values({
          productId: product.id,
          sku: `${p.handle}-${SIZES[i]}`.toUpperCase(),
          priceAmount: p.price,
          compareAtAmount: p.compareAt ?? null,
          option1: SIZES[i],
          option2: p.colour,
          option3: 'Cotton',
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
