import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requireStaff, type StaffContext } from '../lib/auth';
import {
  buildActivityFeed,
  markAllNotificationsRead,
  markNotificationsRead,
  type ActivityType,
} from '../lib/activity';
import { serializeOrder } from '../lib/orders';
import { invalidatePricingCache } from '../lib/pricing';
import { commitStock, restock } from '../lib/inventory';
import { razorpay, razorpayConfigured } from '../lib/razorpay';
import {
  cancelShipment,
  createReversePickup,
  createShipment,
  delhiveryConfigured,
  delhiveryPickupLocation,
  fetchPackingSlip,
} from '../lib/delhivery';
import { syncOrderTracking } from '../lib/tracking';
import { listOrderNotifications, notifyOrderEvent, notifyOrderEventDetached } from '../lib/notifications';
import { mailDetached } from '../lib/emails/context';
import { sendOrderShipped } from '../lib/emails/order-shipped';
import { sendOrderDelivered } from '../lib/emails/order-delivered';
import { sendOrderCancelled } from '../lib/emails/order-cancelled';
import { DEFAULT_SELLER, getSeller, isValidGstin } from '../lib/seller';
import { issueRefund } from '../lib/refunds';
import { reversePickupAvailable, serializeReturn } from '../lib/returns';
import {
  EWAYBILL_THRESHOLD_PAISE,
  consigneeFrom,
  describeItems,
  measurePackage,
  sellerBlock,
  type ShippingAddressJson,
} from '../lib/shipment';
import { supabaseAdmin } from '../lib/supabase';
import { brand } from '../lib/brand';
import { ADMIN_PREVIEW_TTL_SECONDS, setDesignAssetStatus, signDesignUrl } from '../lib/design-assets';

/** Orders with a Delhivery booking mid-flight — blocks a double-click from minting two waybills. */
const bookingInFlight = new Set<string>();

/** "Khorda OR, India" from an order shipping address; IN is rendered as India. */
function formatLocation(a: unknown): string | null {
  if (!a || typeof a !== 'object') return null;
  const addr = a as { city?: string; state?: string; country?: string };
  if (!addr.city) return null;
  const country = !addr.country || addr.country === 'IN' ? 'India' : addr.country;
  const place = [addr.city, addr.state].filter(Boolean).join(' ');
  return `${place}, ${country}`;
}

function staffOf(req: FastifyRequest): StaffContext {
  return (req as FastifyRequest & { staff?: StaffContext }).staff!;
}

const variantInput = z.object({
  id: z.string().uuid().optional(),
  option1: z.string().nullable().optional(),
  option2: z.string().nullable().optional(),
  option3: z.string().nullable().optional(),
  priceAmount: z.number().int().nonnegative(),
  compareAtAmount: z.number().int().nonnegative().nullable().optional(),
  sku: z.string().nullable().optional(),
  available: z.number().int().nonnegative().default(0),
  isActive: z.boolean().optional(),
  // Shipping/customs — drives what we declare to the carrier (weight + volumetric billing).
  weightGrams: z.number().int().positive().max(50000).nullable().optional(),
  lengthCm: z.number().int().positive().max(200).nullable().optional(),
  breadthCm: z.number().int().positive().max(200).nullable().optional(),
  heightCm: z.number().int().positive().max(200).nullable().optional(),
  hsnCode: z.string().max(12).nullable().optional(),
});

/** Shipping columns shared by the create and update paths — undefined leaves the DB default. */
function shippingFieldsOf(v: z.infer<typeof variantInput>) {
  return {
    weightGrams: v.weightGrams ?? undefined,
    lengthCm: v.lengthCm ?? undefined,
    breadthCm: v.breadthCm ?? undefined,
    heightCm: v.heightCm ?? undefined,
    hsnCode: v.hsnCode ?? null,
  };
}

// Shopify-style category metafields: key → list of taxonomy values (jsonb). Values the admin
// chose from a fixed vocabulary (e.g. { care_instructions: ['Machine washable'] }).
const metafieldsInput = z.record(z.string(), z.array(z.string()));

// Product images, grouped by colour. URL-based: the full image URL is stored in `storage_path`
// (mediaUrl() on the storefront passes absolute http(s) URLs through unchanged).
const mediaInput = z.array(
  z.object({
    color: z.string().nullable().optional(),
    url: z.string().url(),
    alt: z.string().nullable().optional(),
  }),
);

const productInput = z.object({
  title: z.string().min(1),
  handle: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/, 'handle must be lowercase, digits and hyphens'),
  description: z.string().nullable().optional(),
  productType: z.string().nullable().optional(),
  vendor: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  collectionIds: z.array(z.string().uuid()).optional(),
  status: z.enum(['draft', 'active', 'archived']).default('draft'),
  metafields: metafieldsInput.optional(),
  media: mediaInput.optional(),
  variants: z.array(variantInput).min(1),
  /** Offered in the storefront's "Design Your Own" custom-print picker (Backend §16). */
  customPrintEligible: z.boolean().default(false),
});

/**
 * Replace a product's media with the supplied list (stored in list order). `undefined` leaves
 * media untouched; `[]` clears it. Blank URLs are dropped.
 */
async function replaceMedia(
  productId: string,
  media: { color?: string | null; url: string; alt?: string | null }[] | undefined,
) {
  if (!media || !db) return;
  await db.delete(schema.productMedia).where(eq(schema.productMedia.productId, productId));
  const rows = media
    .filter((m) => m.url && m.url.trim())
    .map((m, i) => ({
      productId,
      color: m.color?.trim() || null,
      storagePath: m.url.trim(),
      alt: m.alt?.trim() || null,
      position: i,
    }));
  if (rows.length) await db.insert(schema.productMedia).values(rows);
}

/** Normalize tags: trim, drop blanks, dedupe (case-insensitive, first spelling wins). */
function cleanTags(tags: string[] | undefined): string[] | undefined {
  if (!tags) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const v = t.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

/**
 * Replace a product's category metafields with the supplied map (namespace 'category').
 * Empty/blank values are dropped; a `{}` clears them. `undefined` leaves them untouched.
 */
async function replaceCategoryMetafields(
  productId: string,
  metafields: Record<string, string[]> | undefined,
) {
  if (!metafields || !db) return;
  await db
    .delete(schema.productMetafields)
    .where(
      and(
        eq(schema.productMetafields.productId, productId),
        eq(schema.productMetafields.namespace, 'category'),
      ),
    );
  const rows = Object.entries(metafields)
    .map(([key, vals]) => ({ key, vals: (vals ?? []).map((v) => v.trim()).filter(Boolean) }))
    .filter((r) => r.vals.length > 0)
    .map((r) => ({ productId, namespace: 'category', key: r.key, value: r.vals }));
  if (rows.length) await db.insert(schema.productMetafields).values(rows);
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * An optional text override that stores NULL rather than "" when the admin clears the field.
 *
 * The storefront picks these up with `seo_title ?? fallback`, and `?? ` does not treat an
 * empty string as absent — a cleared field saved as "" would render an empty <title> and
 * suppress the fallback entirely. Normalising on write keeps that impossible.
 *
 * `max` is the point past which Google truncates, so the form pushes back instead of the SERP.
 */
const seoOverride = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (typeof v === 'string' && !v.trim() ? null : v));

/**
 * Replace a product's collection memberships (collection_products join). `undefined` leaves them
 * untouched; `[]` clears them. Unknown collection ids are silently skipped by the FK.
 */
async function replaceCollections(productId: string, collectionIds: string[] | undefined) {
  if (!collectionIds || !db) return;
  await db.delete(schema.collectionProducts).where(eq(schema.collectionProducts.productId, productId));
  if (collectionIds.length) {
    const valid = await db
      .select({ id: schema.collections.id })
      .from(schema.collections)
      .where(inArray(schema.collections.id, collectionIds));
    const validIds = new Set(valid.map((c) => c.id));
    const rows = collectionIds
      .filter((cid) => validIds.has(cid))
      .map((cid, i) => ({ collectionId: cid, productId, position: i }));
    if (rows.length) await db.insert(schema.collectionProducts).values(rows).onConflictDoNothing();
  }
}

/** Replace a collection's product membership (from the collection side). Order is preserved. */
async function replaceCollectionProducts(collectionId: string, productIds: string[]) {
  if (!db) return;
  await db
    .delete(schema.collectionProducts)
    .where(eq(schema.collectionProducts.collectionId, collectionId));
  if (productIds.length) {
    const valid = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(inArray(schema.products.id, productIds));
    const validIds = new Set(valid.map((p) => p.id));
    const rows = productIds
      .filter((pid) => validIds.has(pid))
      .map((pid, i) => ({ collectionId, productId: pid, position: i }));
    if (rows.length) await db.insert(schema.collectionProducts).values(rows).onConflictDoNothing();
  }
}

/**
 * Set the sellable count for a variant at the default location while preserving the
 * `available = on_hand − committed − unavailable` invariant (existing reservations are respected).
 */
async function setVariantStock(variantId: string, available: number, locationId: string) {
  const [lvl] = await db!
    .select()
    .from(schema.inventoryLevels)
    .where(
      and(
        eq(schema.inventoryLevels.variantId, variantId),
        eq(schema.inventoryLevels.locationId, locationId),
      ),
    )
    .limit(1);
  const committed = lvl?.committed ?? 0;
  const unavailable = lvl?.unavailable ?? 0;
  const onHand = available + committed + unavailable;
  if (lvl) {
    await db!
      .update(schema.inventoryLevels)
      .set({ available, onHand, updatedAt: new Date() })
      .where(eq(schema.inventoryLevels.id, lvl.id));
  } else {
    await db!.insert(schema.inventoryLevels).values({ variantId, locationId, available, onHand });
  }
}

const DEFAULT_SETTINGS = {
  tax: { gstRate: 5, inclusive: true },
  cod: { enabled: true, minOrderAmount: 20000, maxOrderAmount: 500000, advanceAmount: 20000 },
  shipping: { rateAmount: 19900, freePrepaid: true },
  seller: DEFAULT_SELLER,
  returns: { windowDays: 7, enabled: true },
  /** Added to a line's price when it carries a custom-print design (Backend §16). */
  customPrint: { singleSideSurchargeAmount: 0, bothSidesSurchargeAmount: 0 },
};

/** Count active owners, optionally excluding one — guards the last-owner from being locked out. */
async function activeOwnerCount(excludeUserId?: string): Promise<number> {
  if (!db) return 0;
  const rows = await db
    .select({ userId: schema.staffMembers.userId })
    .from(schema.staffMembers)
    .where(and(eq(schema.staffMembers.role, 'owner'), eq(schema.staffMembers.isActive, true)));
  return rows.filter((r) => r.userId !== excludeUserId).length;
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireStaff);

  // Current staff member's identity + role — lets the admin UI gate owner/manager-only actions.
  app.get('/v1/admin/me', async (req) => {
    const staff = staffOf(req);
    if (!db) return staff;
    const [profile] = await db
      .select({ email: schema.profiles.email, fullName: schema.profiles.fullName })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, staff.userId))
      .limit(1);
    return {
      userId: staff.userId,
      role: staff.role,
      email: profile?.email ?? null,
      name: profile?.fullName ?? null,
    };
  });

  // Global search — products, collections, orders, customers (for the ⌘K palette).
  app.get<{ Querystring: { q?: string } }>('/v1/admin/search', async (req) => {
    const empty = { products: [], collections: [], orders: [], customers: [] };
    const q = (req.query.q ?? '').trim();
    if (!db || q.length < 1) return empty;
    const like = `%${q}%`;

    const [products, collections, orders, customers] = await Promise.all([
      db
        .select({
          id: schema.products.id,
          title: schema.products.title,
          handle: schema.products.handle,
          status: schema.products.status,
        })
        .from(schema.products)
        .where(or(ilike(schema.products.title, like), ilike(schema.products.handle, like)))
        .limit(6),
      db
        .select({
          id: schema.collections.id,
          title: schema.collections.title,
          handle: schema.collections.handle,
        })
        .from(schema.collections)
        .where(or(ilike(schema.collections.title, like), ilike(schema.collections.handle, like)))
        .limit(6),
      db
        .select({
          id: schema.orders.id,
          orderNumber: schema.orders.orderNumber,
          email: schema.orders.email,
          phone: schema.orders.phone,
          totalAmount: schema.orders.totalAmount,
          paymentStatus: schema.orders.paymentStatus,
        })
        .from(schema.orders)
        .where(
          or(
            ilike(schema.orders.orderNumber, like),
            ilike(schema.orders.email, like),
            ilike(schema.orders.phone, like),
          ),
        )
        .orderBy(desc(schema.orders.createdAt))
        .limit(6),
      db
        .select({
          id: schema.profiles.id,
          fullName: schema.profiles.fullName,
          email: schema.profiles.email,
          phone: schema.profiles.phone,
        })
        .from(schema.profiles)
        .where(
          or(
            ilike(schema.profiles.fullName, like),
            ilike(schema.profiles.email, like),
            ilike(schema.profiles.phone, like),
          ),
        )
        .limit(6),
    ]);

    return { products, collections, orders, customers };
  });

  // List (all statuses) with min price, variant count + total sellable inventory.
  app.get('/v1/admin/products', async () => {
    if (!db) return [];
    const prods = await db
      .select()
      .from(schema.products)
      .orderBy(desc(schema.products.createdAt))
      .limit(200);
    if (!prods.length) return [];
    const ids = prods.map((p) => p.id);
    const vars = await db.select().from(schema.variants).where(inArray(schema.variants.productId, ids));
    const variantIds = vars.map((v) => v.id);
    const inv = variantIds.length
      ? await db
          .select()
          .from(schema.inventoryLevels)
          .where(inArray(schema.inventoryLevels.variantId, variantIds))
      : [];
    const availByVariant = new Map<string, number>();
    for (const l of inv) availByVariant.set(l.variantId, (availByVariant.get(l.variantId) ?? 0) + l.available);
    return prods.map((p) => {
      const pv = vars.filter((v) => v.productId === p.id);
      return {
        id: p.id,
        title: p.title,
        handle: p.handle,
        status: p.status,
        productType: p.productType,
        vendor: p.vendor,
        category: p.category,
        variantCount: pv.length,
        available: pv.reduce((s, v) => s + (availByVariant.get(v.id) ?? 0), 0),
        priceAmount: pv.length ? Math.min(...pv.map((v) => v.priceAmount)) : 0,
      };
    });
  });

  app.get<{ Params: { id: string } }>('/v1/admin/products/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, req.params.id))
      .limit(1);
    if (!product) return reply.code(404).send({ error: 'not found' });
    const variants = await db
      .select()
      .from(schema.variants)
      .where(eq(schema.variants.productId, product.id))
      .orderBy(schema.variants.position);
    const inv = variants.length
      ? await db
          .select()
          .from(schema.inventoryLevels)
          .where(inArray(schema.inventoryLevels.variantId, variants.map((v) => v.id)))
      : [];
    const availByVariant = new Map<string, number>();
    for (const l of inv) availByVariant.set(l.variantId, (availByVariant.get(l.variantId) ?? 0) + l.available);
    const mfs = await db
      .select()
      .from(schema.productMetafields)
      .where(
        and(
          eq(schema.productMetafields.productId, product.id),
          eq(schema.productMetafields.namespace, 'category'),
        ),
      );
    const metafields: Record<string, string[]> = {};
    for (const m of mfs) metafields[m.key] = Array.isArray(m.value) ? (m.value as string[]) : [];
    const cps = await db
      .select({ collectionId: schema.collectionProducts.collectionId })
      .from(schema.collectionProducts)
      .where(eq(schema.collectionProducts.productId, product.id));
    const mediaRows = await db
      .select()
      .from(schema.productMedia)
      .where(eq(schema.productMedia.productId, product.id))
      .orderBy(schema.productMedia.position);
    return {
      ...product,
      variants: variants.map((v) => ({ ...v, available: availByVariant.get(v.id) ?? 0 })),
      metafields,
      collectionIds: cps.map((c) => c.collectionId),
      media: mediaRows.map((m) => ({ color: m.color, url: m.storagePath, alt: m.alt })),
    };
  });

  // Create product + options + variants + inventory.
  app.post('/v1/admin/products', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const parsed = productInput.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid', details: parsed.error.flatten() });
    }
    const input = parsed.data;
    try {
      const [loc] = await db.select().from(schema.locations).limit(1);
      const [product] = await db
        .insert(schema.products)
        .values({
          title: input.title,
          handle: input.handle,
          description: input.description ?? null,
          productType: input.productType ?? null,
          vendor: input.vendor ?? brand.name,
          category: input.category ?? null,
          tags: cleanTags(input.tags) ?? [],
          status: input.status,
          publishedAt: input.status === 'active' ? new Date() : null,
          customPrintEligible: input.customPrintEligible,
        })
        .returning();
      if (!product) return reply.code(500).send({ error: 'insert failed' });

      await db.insert(schema.productOptions).values([
        { productId: product.id, name: 'Size', position: 0 },
        { productId: product.id, name: 'Colour', position: 1 },
        { productId: product.id, name: 'Fabric', position: 2 },
      ]);

      await replaceCategoryMetafields(product.id, input.metafields);
      await replaceCollections(product.id, input.collectionIds);
      await replaceMedia(product.id, input.media);

      for (let i = 0; i < input.variants.length; i++) {
        const v = input.variants[i]!;
        const [variant] = await db
          .insert(schema.variants)
          .values({
            productId: product.id,
            sku: v.sku ?? null,
            priceAmount: v.priceAmount,
            compareAtAmount: v.compareAtAmount ?? null,
            option1: v.option1 ?? null,
            option2: v.option2 ?? null,
            option3: v.option3 ?? null,
            isActive: v.isActive ?? true,
            position: i,
            ...shippingFieldsOf(v),
          })
          .returning();
        if (!variant) continue;
        if (loc) {
          await db.insert(schema.inventoryLevels).values({
            variantId: variant.id,
            locationId: loc.id,
            available: v.available,
            onHand: v.available,
          });
        }
      }
      return reply.code(201).send({ id: product.id });
    } catch (err) {
      req.log.error(err);
      return reply.code(409).send({ error: 'could not create (handle may already exist)' });
    }
  });

  // Update product fields / status.
  app.patch<{ Params: { id: string } }>('/v1/admin/products/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        productType: z.string().nullable().optional(),
        vendor: z.string().nullable().optional(),
        category: z.string().nullable().optional(),
        tags: z.array(z.string()).optional(),
        collectionIds: z.array(z.string().uuid()).optional(),
        status: z.enum(['draft', 'active', 'archived']).optional(),
        metafields: metafieldsInput.optional(),
        media: mediaInput.optional(),
        customPrintEligible: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });

    const { metafields, collectionIds, tags, media, ...fields } = body.data;
    const patch: Record<string, unknown> = { ...fields, updatedAt: new Date() };
    if (tags !== undefined) patch.tags = cleanTags(tags) ?? [];
    if (fields.status === 'active') patch.publishedAt = new Date();

    await db.update(schema.products).set(patch).where(eq(schema.products.id, req.params.id));
    await replaceCategoryMetafields(req.params.id, metafields);
    await replaceCollections(req.params.id, collectionIds);
    await replaceMedia(req.params.id, media);
    return { ok: true };
  });

  // Sync variants + stock for an existing product (add / edit / remove + set sellable stock).
  app.put<{ Params: { id: string } }>('/v1/admin/products/:id/variants', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, req.params.id))
      .limit(1);
    if (!product) return reply.code(404).send({ error: 'not found' });
    const parsed = z.object({ variants: z.array(variantInput).min(1) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid', details: parsed.error.flatten() });

    const [loc] = await db.select().from(schema.locations).limit(1);
    const existing = await db
      .select()
      .from(schema.variants)
      .where(eq(schema.variants.productId, product.id));
    const existingIds = new Set(existing.map((v) => v.id));
    const keepIds = new Set(parsed.data.variants.map((v) => v.id).filter(Boolean) as string[]);

    // Remove variants dropped from the payload — null out order history, drop cart lines, delete.
    const toDelete = existing.filter((v) => !keepIds.has(v.id)).map((v) => v.id);
    if (toDelete.length) {
      await db.update(schema.orderItems).set({ variantId: null }).where(inArray(schema.orderItems.variantId, toDelete));
      await db.delete(schema.cartItems).where(inArray(schema.cartItems.variantId, toDelete));
      await db.delete(schema.variants).where(inArray(schema.variants.id, toDelete)); // inventory cascades
    }

    try {
      for (let i = 0; i < parsed.data.variants.length; i++) {
        const v = parsed.data.variants[i]!;
        if (v.id && existingIds.has(v.id)) {
          await db
            .update(schema.variants)
            .set({
              priceAmount: v.priceAmount,
              compareAtAmount: v.compareAtAmount ?? null,
              sku: v.sku ?? null,
              option1: v.option1 ?? null,
              option2: v.option2 ?? null,
              option3: v.option3 ?? null,
              isActive: v.isActive ?? true,
              position: i,
              ...shippingFieldsOf(v),
            })
            .where(eq(schema.variants.id, v.id));
          if (loc) await setVariantStock(v.id, v.available, loc.id);
        } else {
          const [nv] = await db
            .insert(schema.variants)
            .values({
              productId: product.id,
              priceAmount: v.priceAmount,
              compareAtAmount: v.compareAtAmount ?? null,
              sku: v.sku ?? null,
              option1: v.option1 ?? null,
              option2: v.option2 ?? null,
              option3: v.option3 ?? null,
              isActive: v.isActive ?? true,
              position: i,
              ...shippingFieldsOf(v),
            })
            .returning();
          if (nv && loc) await setVariantStock(nv.id, v.available, loc.id);
        }
      }
    } catch (err) {
      req.log.error(err);
      return reply.code(409).send({ error: 'duplicate variant (same size/colour/fabric) or SKU' });
    }

    await db.update(schema.products).set({ updatedAt: new Date() }).where(eq(schema.products.id, product.id));
    return { ok: true };
  });

  // Delete a product — safe: keep order history (null variant refs), drop cart lines, then cascade.
  app.delete<{ Params: { id: string } }>('/v1/admin/products/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, req.params.id))
      .limit(1);
    if (!product) return reply.code(404).send({ error: 'not found' });

    const vars = await db
      .select({ id: schema.variants.id })
      .from(schema.variants)
      .where(eq(schema.variants.productId, product.id));
    const vIds = vars.map((v) => v.id);
    if (vIds.length) {
      await db.update(schema.orderItems).set({ variantId: null }).where(inArray(schema.orderItems.variantId, vIds));
      await db.delete(schema.cartItems).where(inArray(schema.cartItems.variantId, vIds));
    }
    // Cascades variants, inventory_levels, product_media, product_options, metafields, collection_products.
    await db.delete(schema.products).where(eq(schema.products.id, product.id));
    return reply.code(204).send();
  });

  // Option suggestions for the product form — curated defaults ∪ values already in the catalog.
  app.get('/v1/admin/product-options', async () => {
    const DEFAULTS = {
      sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Free Size'],
      colours: ['Black', 'White', 'Beige', 'Grey', 'Navy', 'Olive', 'Maroon', 'Brown', 'Blue', 'Green', 'Red', 'Cream', 'Mustard', 'Lavender'],
      fabrics: ['Cotton', 'Cotton Blend', 'Polyester', 'Poly-Cotton', 'Linen', 'Fleece', 'Terry', 'Supima Cotton'],
      types: ['T-Shirt', 'Polo', 'Shirt', 'Hoodie', 'Sweatshirt', 'Jeans', 'Trouser', 'Shorts', 'Jacket', 'Co-ord Set'],
      categories: ['T-Shirts in Clothing Tops', 'Polos in Clothing Tops', 'Shirts in Clothing Tops', 'Hoodies in Clothing Tops', 'Jeans in Clothing Bottoms', 'Trousers in Clothing Bottoms'],
      vendors: [brand.name],
      tags: ['tshirt', 't-shirt', 'oversized', 'regular fit', 'polo', 'premium', 'cotton', 'gym', 'casual', 'streetwear', 'new drop', 'bestseller'],
    };
    if (!db) return DEFAULTS;

    const vars = await db
      .select({ o1: schema.variants.option1, o2: schema.variants.option2, o3: schema.variants.option3 })
      .from(schema.variants);
    const prods = await db
      .select({ t: schema.products.productType, c: schema.products.category, v: schema.products.vendor, tags: schema.products.tags })
      .from(schema.products);

    const merge = (base: string[], extra: (string | null)[]) =>
      Array.from(new Set([...base, ...extra.filter((x): x is string => !!x && x.trim().length > 0)])).sort(
        (a, b) => a.localeCompare(b),
      );

    return {
      sizes: merge(DEFAULTS.sizes, vars.map((v) => v.o1)),
      colours: merge(DEFAULTS.colours, vars.map((v) => v.o2)),
      fabrics: merge(DEFAULTS.fabrics, vars.map((v) => v.o3)),
      types: merge(DEFAULTS.types, prods.map((p) => p.t)),
      categories: merge(DEFAULTS.categories, prods.map((p) => p.c)),
      vendors: merge(DEFAULTS.vendors, prods.map((p) => p.v)),
      tags: merge(DEFAULTS.tags, prods.flatMap((p) => p.tags ?? [])),
    };
  });

  // ---------------- Collections ----------------
  // List with product counts (list order: position, then title).
  app.get('/v1/admin/collections', async () => {
    if (!db) return [];
    const cols = await db
      .select()
      .from(schema.collections)
      .orderBy(schema.collections.position, schema.collections.title);
    const cps = await db
      .select({ cid: schema.collectionProducts.collectionId })
      .from(schema.collectionProducts);
    const countByCol = new Map<string, number>();
    for (const r of cps) countByCol.set(r.cid, (countByCol.get(r.cid) ?? 0) + 1);
    return cols.map((c) => ({
      id: c.id,
      title: c.title,
      handle: c.handle,
      description: c.description,
      isFeatured: c.isFeatured,
      position: c.position,
      publishedAt: c.publishedAt,
      productCount: countByCol.get(c.id) ?? 0,
    }));
  });

  // Detail with its member products (in curated order).
  app.get<{ Params: { id: string } }>('/v1/admin/collections/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [col] = await db
      .select()
      .from(schema.collections)
      .where(eq(schema.collections.id, req.params.id))
      .limit(1);
    if (!col) return reply.code(404).send({ error: 'not found' });
    const cps = await db
      .select()
      .from(schema.collectionProducts)
      .where(eq(schema.collectionProducts.collectionId, col.id))
      .orderBy(schema.collectionProducts.position);
    const pids = cps.map((c) => c.productId);
    const prods = pids.length
      ? await db.select().from(schema.products).where(inArray(schema.products.id, pids))
      : [];
    const byId = new Map(prods.map((p) => [p.id, p]));
    const products = pids
      .map((pid) => byId.get(pid))
      .filter((p): p is (typeof prods)[number] => !!p)
      .map((p) => ({ id: p.id, title: p.title, handle: p.handle, status: p.status }));
    return { ...col, products };
  });

  app.post('/v1/admin/collections', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).max(120),
        description: z.string().nullable().optional(),
        seoTitle: seoOverride(70),
        seoDescription: seoOverride(200),
        isFeatured: z.boolean().optional(),
        productIds: z.array(z.string().uuid()).optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const handle = slugify(body.data.title);
    if (!handle) return reply.code(400).send({ error: 'invalid title' });
    try {
      const [row] = await db
        .insert(schema.collections)
        .values({
          title: body.data.title,
          handle,
          description: body.data.description ?? null,
          seoTitle: body.data.seoTitle ?? null,
          seoDescription: body.data.seoDescription ?? null,
          isFeatured: body.data.isFeatured ?? false,
          publishedAt: new Date(),
        })
        .returning({ id: schema.collections.id, title: schema.collections.title, handle: schema.collections.handle });
      if (row && body.data.productIds) await replaceCollectionProducts(row.id, body.data.productIds);
      return reply.code(201).send(row);
    } catch {
      // Handle already exists — return the existing collection so the picker can select it.
      const [existing] = await db
        .select({ id: schema.collections.id, title: schema.collections.title, handle: schema.collections.handle })
        .from(schema.collections)
        .where(eq(schema.collections.handle, handle))
        .limit(1);
      if (existing) return reply.send(existing);
      return reply.code(409).send({ error: 'could not create collection' });
    }
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/collections/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).max(120).optional(),
        description: z.string().nullable().optional(),
        seoTitle: seoOverride(70),
        seoDescription: seoOverride(200),
        isFeatured: z.boolean().optional(),
        productIds: z.array(z.string().uuid()).optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const { productIds, ...fields } = body.data;
    if (Object.keys(fields).length) {
      await db.update(schema.collections).set(fields).where(eq(schema.collections.id, req.params.id));
    }
    if (productIds !== undefined) await replaceCollectionProducts(req.params.id, productIds);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/collections/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [col] = await db
      .select({ id: schema.collections.id })
      .from(schema.collections)
      .where(eq(schema.collections.id, req.params.id))
      .limit(1);
    if (!col) return reply.code(404).send({ error: 'not found' });
    // collection_products rows cascade (FK onDelete cascade).
    await db.delete(schema.collections).where(eq(schema.collections.id, col.id));
    return reply.code(204).send();
  });

  // ---------------- Orders ----------------
  app.get<{ Querystring: { status?: string; payment?: string } }>('/v1/admin/orders', async (req) => {
    if (!db) return [];
    const rows = await db
      .select()
      .from(schema.orders)
      .orderBy(desc(schema.orders.createdAt))
      .limit(200);
    const filtered = rows.filter(
      (o) =>
        (!req.query.status || o.status === req.query.status) &&
        (!req.query.payment || o.paymentStatus === req.query.payment),
    );
    return filtered.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      email: o.email,
      phone: o.phone,
      status: o.status,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      fulfillmentStatus: o.fulfillmentStatus,
      deliveryStatus: o.deliveryStatus,
      totalAmount: o.totalAmount,
      createdAt: o.createdAt,
    }));
  });

  app.get<{ Params: { id: string } }>('/v1/admin/orders/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const order = await serializeOrder(req.params.id);
    if (!order) return reply.code(404).send({ error: 'not found' });
    return order;
  });

  // Customers: registered accounts (profiles) with lifetime order stats. Staff accounts excluded.
  app.get('/v1/admin/customers', async () => {
    if (!db) return [];
    const rows = await db
      .select({
        id: schema.profiles.id,
        fullName: schema.profiles.fullName,
        email: schema.profiles.email,
        phone: schema.profiles.phone,
        marketingOptIn: schema.profiles.marketingOptIn,
        createdAt: schema.profiles.createdAt,
        ordersCount: sql<number>`count(${schema.orders.id})`,
        // Amount spent counts paid orders only (Shopify semantics).
        amountSpent: sql<number>`coalesce(sum(${schema.orders.totalAmount}) filter (where ${schema.orders.paymentStatus} = 'paid'), 0)`,
      })
      .from(schema.profiles)
      .leftJoin(schema.orders, eq(schema.orders.customerId, schema.profiles.id))
      .groupBy(schema.profiles.id)
      .orderBy(desc(schema.profiles.createdAt))
      .limit(500);

    // Location = most recent order's shipping address (blank until a customer orders).
    const orderRows = await db
      .select({
        customerId: schema.orders.customerId,
        shippingAddress: schema.orders.shippingAddress,
      })
      .from(schema.orders)
      .orderBy(desc(schema.orders.createdAt));
    const locationByCustomer = new Map<string, string>();
    for (const o of orderRows) {
      if (!o.customerId || locationByCustomer.has(o.customerId)) continue;
      const loc = formatLocation(o.shippingAddress);
      if (loc) locationByCustomer.set(o.customerId, loc);
    }

    const staff = await db.select({ userId: schema.staffMembers.userId }).from(schema.staffMembers);
    const staffIds = new Set(staff.map((s) => s.userId));

    return rows
      .filter((r) => !staffIds.has(r.id))
      .map((r) => ({
        id: r.id,
        name: r.fullName?.trim() || r.email || 'Unknown',
        email: r.email,
        phone: r.phone,
        marketingOptIn: r.marketingOptIn,
        ordersCount: Number(r.ordersCount) || 0,
        amountSpent: Number(r.amountSpent) || 0,
        location: locationByCustomer.get(r.id) ?? null,
        createdAt: r.createdAt,
      }));
  });

  // Customer detail: profile + saved addresses + full order history (support drill-down, Backend §customers).
  app.get<{ Params: { id: string } }>('/v1/admin/customers/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [customer] = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.id, req.params.id))
      .limit(1);
    if (!customer) return reply.code(404).send({ error: 'not found' });

    const [addresses, orders] = await Promise.all([
      db
        .select()
        .from(schema.addresses)
        .where(eq(schema.addresses.customerId, customer.id))
        .orderBy(desc(schema.addresses.isDefault)),
      db
        .select({
          id: schema.orders.id,
          orderNumber: schema.orders.orderNumber,
          status: schema.orders.status,
          paymentMethod: schema.orders.paymentMethod,
          paymentStatus: schema.orders.paymentStatus,
          fulfillmentStatus: schema.orders.fulfillmentStatus,
          deliveryStatus: schema.orders.deliveryStatus,
          totalAmount: schema.orders.totalAmount,
          createdAt: schema.orders.createdAt,
        })
        .from(schema.orders)
        .where(eq(schema.orders.customerId, customer.id))
        .orderBy(desc(schema.orders.createdAt)),
    ]);

    return {
      id: customer.id,
      name: customer.fullName?.trim() || customer.email || 'Unknown',
      email: customer.email,
      phone: customer.phone,
      marketingOptIn: customer.marketingOptIn,
      createdAt: customer.createdAt,
      addresses,
      orders,
      ordersCount: orders.length,
      amountSpent: orders.filter((o) => o.paymentStatus === 'paid').reduce((s, o) => s + o.totalAmount, 0),
    };
  });

  // Fulfil: attach carrier + tracking, mark shipped (manual fulfilment at MVP, Backend §3.7).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/fulfillment', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        carrier: z.string().min(1).max(80),
        trackingNumber: z.string().max(120).nullable().optional(),
        trackingUrl: z.string().url().max(400).nullable().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });

    await db.insert(schema.fulfillments).values({
      orderId: order.id,
      status: 'shipped',
      carrier: body.data.carrier,
      trackingNumber: body.data.trackingNumber ?? null,
      trackingUrl: body.data.trackingUrl ?? null,
      shippedAt: new Date(),
    });
    await db
      .update(schema.orders)
      .set({ fulfillmentStatus: 'fulfilled', deliveryStatus: 'in_transit', updatedAt: new Date() })
      .where(eq(schema.orders.id, order.id));
    await db.insert(schema.orderEvents).values({
      orderId: order.id,
      type: 'fulfilled',
      message: `Shipped via ${body.data.carrier}${body.data.trackingNumber ? ` · ${body.data.trackingNumber}` : ''}`,
      actor: staffOf(req).userId,
    });
    notifyOrderEventDetached(order.id, 'order_shipped', req.log);
    mailDetached(() => sendOrderShipped(order.id, req.log), req.log);
    return { ok: true };
  });

  // Customer-notification timeline for one order — what we sent, and whether it landed.
  app.get<{ Params: { id: string } }>('/v1/admin/orders/:id/notifications', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    return { notifications: await listOrderNotifications(req.params.id) };
  });

  // Deliberate re-send after a failure (bad number corrected, template fixed). Bypasses the
  // dedupe guard, so it's staff-only and always audited by the notification_log row it writes.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/notifications/resend', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        event: z.enum([
          'order_confirmed',
          'order_shipped',
          'out_for_delivery',
          'order_delivered',
          'order_cancelled',
          'refund_initiated',
          'cod_confirm',
        ]),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });

    const result = await notifyOrderEvent(req.params.id, body.data.event, { resend: true });
    if (result.outcome === 'sent') return { ok: true, messageId: result.messageId };
    return reply.code(422).send({ error: result.outcome, reason: result.reason });
  });

  // Fulfil via Delhivery: books a real shipment (waybill) instead of a manually-typed tracking number.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/fulfillment/delhivery', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!delhiveryConfigured || !delhiveryPickupLocation) {
      return reply.code(503).send({ error: 'delhivery_not_configured' });
    }
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });

    // Booking is not idempotent at Delhivery's end — a second call mints a second waybill and a
    // second pickup we'd be billed for. Guard on both an already-recorded shipment and a call
    // still in flight (double-click, before the first booking has written its fulfillment row).
    const [existing] = await db
      .select()
      .from(schema.fulfillments)
      .where(eq(schema.fulfillments.orderId, order.id))
      .limit(1);
    if (existing?.trackingNumber) {
      return reply.code(409).send({
        error: 'already_fulfilled',
        carrier: existing.carrier,
        waybill: existing.trackingNumber,
        trackingUrl: existing.trackingUrl,
      });
    }
    if (bookingInFlight.has(order.id)) {
      return reply.code(409).send({ error: 'booking_in_progress' });
    }
    bookingInFlight.add(order.id);

    const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id));
    if (!items.length) {
      bookingInFlight.delete(order.id);
      return reply.code(422).send({ error: 'order has no items' });
    }

    const addr = order.shippingAddress as ShippingAddressJson;
    const ewaybill = (req.body as { ewaybillNumber?: string } | undefined)?.ewaybillNumber?.trim() || null;

    try {
      const [metrics, seller] = await Promise.all([measurePackage(items), sellerBlock()]);
      // Above ₹50k Delhivery rejects the consignment without an e-waybill; fail here with a clear
      // reason instead of letting their API return an opaque error.
      if (order.totalAmount > EWAYBILL_THRESHOLD_PAISE && !ewaybill) {
        bookingInFlight.delete(order.id);
        return reply.code(422).send({ error: 'ewaybill_required', threshold: EWAYBILL_THRESHOLD_PAISE });
      }

      const shipment = await createShipment({
        orderNumber: order.orderNumber,
        paymentMode: order.paymentMethod === 'cod' ? 'COD' : 'Prepaid',
        codAmount: Math.round(order.codAmount / 100),
        totalAmount: Math.round(order.totalAmount / 100),
        consignee: consigneeFrom(order, addr),
        productsDescription: describeItems(items),
        quantity: items.reduce((sum, i) => sum + i.quantity, 0),
        weightGrams: metrics.weightGrams,
        dimensions: metrics.dimensions,
        seller,
        hsnCode: metrics.hsnCode,
        ewaybillNumber: ewaybill,
      });
      if (metrics.estimatedVariantIds.length) {
        req.log.warn(
          { orderId: order.id, variantIds: metrics.estimatedVariantIds },
          'delhivery booking used fallback weight/dimensions',
        );
      }

      await db.insert(schema.fulfillments).values({
        orderId: order.id,
        status: 'shipped',
        carrier: 'Delhivery',
        trackingNumber: shipment.waybill,
        trackingUrl: shipment.trackingUrl,
        shippedAt: new Date(),
      });
      await db
        .update(schema.orders)
        .set({ fulfillmentStatus: 'fulfilled', deliveryStatus: 'in_transit', updatedAt: new Date() })
        .where(eq(schema.orders.id, order.id));
      await db.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'fulfilled',
        message: `Shipped via Delhivery · ${shipment.waybill}`,
        actor: staffOf(req).userId,
      });
      notifyOrderEventDetached(order.id, 'order_shipped', req.log);
      mailDetached(() => sendOrderShipped(order.id, req.log), req.log);
      return { ok: true, waybill: shipment.waybill, trackingUrl: shipment.trackingUrl };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'delhivery_booking_failed', details: String(err) });
    } finally {
      bookingInFlight.delete(order.id);
    }
  });

  // Cancel a booked waybill. Delhivery only allows this before the parcel enters their network,
  // so a failure here is expected once it's been picked up — the order stays shipped.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/fulfillment/cancel', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!delhiveryConfigured) return reply.code(503).send({ error: 'delhivery_not_configured' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });

    const [fulfillment] = await db
      .select()
      .from(schema.fulfillments)
      .where(eq(schema.fulfillments.orderId, order.id))
      .limit(1);
    if (!fulfillment?.trackingNumber || fulfillment.carrier !== 'Delhivery') {
      return reply.code(422).send({ error: 'no_delhivery_shipment' });
    }
    if (order.deliveryStatus === 'delivered') {
      return reply.code(422).send({ error: 'already_delivered' });
    }

    try {
      await cancelShipment(fulfillment.trackingNumber);
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'delhivery_cancel_failed', details: String(err) });
    }

    // The waybill is dead at the carrier — put the order back to unfulfilled so it can be
    // re-booked (or cancelled outright, which restocks).
    await db.transaction(async (tx) => {
      await tx.delete(schema.fulfillments).where(eq(schema.fulfillments.id, fulfillment.id));
      await tx
        .update(schema.orders)
        .set({ fulfillmentStatus: 'unfulfilled', deliveryStatus: 'not_shipped', updatedAt: new Date() })
        .where(eq(schema.orders.id, order.id));
      await tx.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'fulfillment_cancelled',
        message: `Delhivery shipment cancelled · ${fulfillment.trackingNumber}`,
        actor: staffOf(req).userId,
      });
    });
    return { ok: true, waybill: fulfillment.trackingNumber };
  });

  // Packing slip / shipping label data for printing.
  app.get<{ Params: { id: string } }>('/v1/admin/orders/:id/label', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!delhiveryConfigured) return reply.code(503).send({ error: 'delhivery_not_configured' });
    const [fulfillment] = await db
      .select()
      .from(schema.fulfillments)
      .where(eq(schema.fulfillments.orderId, req.params.id))
      .limit(1);
    if (!fulfillment?.trackingNumber || fulfillment.carrier !== 'Delhivery') {
      return reply.code(422).send({ error: 'no_delhivery_shipment' });
    }
    try {
      const slip = await fetchPackingSlip(fulfillment.trackingNumber);
      if (!slip) return reply.code(404).send({ error: 'label_not_ready' });
      return slip;
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'delhivery_label_failed', details: String(err) });
    }
  });

  // Pull the live status for an order's shipment from Delhivery on demand (the poller does this
  // on a schedule; this is the "refresh now" path from the order screen).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/tracking/sync', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!delhiveryConfigured) return reply.code(503).send({ error: 'delhivery_not_configured' });
    try {
      const result = await syncOrderTracking(req.params.id, { actor: staffOf(req).userId });
      if (result.outcome === 'not_found') return reply.code(404).send({ error: 'not found' });
      if (result.outcome === 'no_shipment') {
        return reply.code(422).send({ error: 'no_delhivery_shipment' });
      }
      return { ok: true, ...result };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'delhivery_tracking_failed', details: String(err) });
    }
  });

  // Mark delivered: for COD, collect cash (→ paid) and commit reserved stock (Backend §8.2).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/deliver', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });

    await db.transaction(async (tx) => {
      if (order.paymentMethod === 'cod' && order.paymentStatus === 'cod_pending') {
        const items = await tx
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, order.id));
        for (const it of items) if (it.variantId) await commitStock(tx, it.variantId, it.quantity);
      }
      await tx
        .update(schema.orders)
        .set({
          deliveryStatus: 'delivered',
          status: 'completed',
          paymentStatus: order.paymentMethod === 'cod' ? 'paid' : order.paymentStatus,
          updatedAt: new Date(),
        })
        .where(eq(schema.orders.id, order.id));
      await tx
        .update(schema.fulfillments)
        .set({ status: 'delivered', deliveredAt: new Date() })
        .where(eq(schema.fulfillments.orderId, order.id));
      await tx.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'delivered',
        message: order.paymentMethod === 'cod' ? 'Delivered · cash collected' : 'Delivered',
        actor: staffOf(req).userId,
      });
    });
    notifyOrderEventDetached(order.id, 'order_delivered', req.log);
    mailDetached(() => sendOrderDelivered(order.id, req.log), req.log);
    return { ok: true };
  });

  // Cancel: restock and mark cancelled (refund handled separately for captured prepaid).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/cancel', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });
    if (order.status === 'cancelled') return { ok: true };

    await db.transaction(async (tx) => {
      const items = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));
      for (const it of items) if (it.variantId) await restock(tx, it.variantId, it.quantity);
      await tx
        .update(schema.orders)
        .set({
          status: 'cancelled',
          cancelledAt: new Date(),
          fulfillmentStatus: 'restocked',
          updatedAt: new Date(),
        })
        .where(eq(schema.orders.id, order.id));
      await tx.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'cancelled',
        message: 'Order cancelled · inventory restocked',
        actor: staffOf(req).userId,
      });
    });
    notifyOrderEventDetached(order.id, 'order_cancelled', req.log);
    mailDetached(() => sendOrderCancelled(order.id, req.log), req.log);
    return { ok: true };
  });

  // Refund (role-gated): record refund, hit Razorpay for captured prepaid, flip payment_status.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/refund', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    if (staff.role !== 'owner' && staff.role !== 'manager') {
      return reply.code(403).send({ error: 'forbidden' });
    }
    const body = z
      .object({ amount: z.number().int().positive(), reason: z.string().max(200).optional() })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });
    if (body.data.amount > order.totalAmount) return reply.code(400).send({ error: 'amount exceeds total' });

    const result = await issueRefund(
      {
        orderId: order.id,
        amount: body.data.amount,
        reason: body.data.reason ?? null,
        staffId: staff.userId,
      },
      { error: (err) => req.log.error(err) },
    );
    return { ok: true, ...result };
  });

  // ---------------- Returns (reverse logistics) ----------------
  app.get<{ Querystring: { status?: string } }>('/v1/admin/returns', async (req) => {
    if (!db) return [];
    const status = req.query.status;
    const valid = schema.returnStatus.enumValues;
    const isValidStatus = (s: string): s is (typeof valid)[number] =>
      (valid as readonly string[]).includes(s);
    const rows = await db
      .select({
        id: schema.returnRequests.id,
        orderId: schema.returnRequests.orderId,
        orderNumber: schema.orders.orderNumber,
        customerName: sql<string>`${schema.orders.shippingAddress}->>'name'`,
        status: schema.returnRequests.status,
        reason: schema.returnRequests.reason,
        refundAmount: schema.returnRequests.refundAmount,
        waybill: schema.returnRequests.waybill,
        trackingUrl: schema.returnRequests.trackingUrl,
        requestedAt: schema.returnRequests.requestedAt,
        paymentMethod: schema.orders.paymentMethod,
      })
      .from(schema.returnRequests)
      .innerJoin(schema.orders, eq(schema.returnRequests.orderId, schema.orders.id))
      .where(status && isValidStatus(status) ? eq(schema.returnRequests.status, status) : undefined)
      .orderBy(desc(schema.returnRequests.requestedAt))
      .limit(200);
    return rows;
  });

  app.get<{ Params: { id: string } }>('/v1/admin/returns/:id', async (req, reply) => {
    const ret = await serializeReturn(req.params.id);
    if (!ret) return reply.code(404).send({ error: 'not found' });
    return ret;
  });

  /**
   * Approve a return. When Delhivery and a return address are both configured this immediately
   * books the reverse pickup so the customer gets a waybill; otherwise the return sits at
   * 'approved' for manual collection rather than failing the whole action.
   */
  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/approve', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [ret] = await db
      .select()
      .from(schema.returnRequests)
      .where(eq(schema.returnRequests.id, req.params.id))
      .limit(1);
    if (!ret) return reply.code(404).send({ error: 'not found' });
    if (ret.status !== 'requested') return reply.code(409).send({ error: 'not_pending', status: ret.status });

    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, ret.orderId)).limit(1);
    if (!order) return reply.code(404).send({ error: 'order not found' });

    const lines = await db
      .select()
      .from(schema.returnItems)
      .where(eq(schema.returnItems.returnId, ret.id));
    const orderItems = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id));
    const titleByItemId = new Map(orderItems.map((i) => [i.id, i.productTitle]));

    let waybill: string | null = null;
    let trackingUrl: string | null = null;
    let bookingError: string | null = null;

    if (delhiveryConfigured && delhiveryPickupLocation && (await reversePickupAvailable())) {
      try {
        const addr = (ret.pickupAddress ?? order.shippingAddress) as ShippingAddressJson;
        const [metrics, seller] = await Promise.all([measurePackage(lines), sellerBlock()]);
        const shipment = await createReversePickup({
          // Suffix keeps the reverse leg distinct from the forward consignment's reference.
          orderNumber: `${order.orderNumber}-R`,
          paymentMode: 'Prepaid',
          codAmount: 0,
          totalAmount: Math.round(ret.refundAmount / 100),
          consignee: consigneeFrom(order, addr),
          productsDescription: lines
            .map((l) => titleByItemId.get(l.orderItemId) ?? 'Item')
            .join(', ')
            .slice(0, 500),
          quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
          weightGrams: metrics.weightGrams,
          dimensions: metrics.dimensions,
          seller,
          hsnCode: metrics.hsnCode,
        });
        waybill = shipment.waybill;
        trackingUrl = shipment.trackingUrl;
      } catch (err) {
        req.log.error(err);
        bookingError = String(err);
      }
    }

    await db.transaction(async (tx) => {
      await tx
        .update(schema.returnRequests)
        .set({
          status: waybill ? 'pickup_scheduled' : 'approved',
          approvedAt: new Date(),
          carrier: waybill ? 'Delhivery' : null,
          waybill,
          trackingUrl,
          updatedAt: new Date(),
        })
        .where(eq(schema.returnRequests.id, ret.id));
      await tx.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'return_approved',
        message: waybill
          ? `Return approved · reverse pickup booked ${waybill}`
          : `Return approved · manual pickup${bookingError ? ' (carrier booking failed)' : ''}`,
        actor: staffOf(req).userId,
      });
    });

    return { ok: true, waybill, trackingUrl, bookingError };
  });

  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/reject', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z.object({ note: z.string().max(500).optional() }).safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const [ret] = await db
      .select()
      .from(schema.returnRequests)
      .where(eq(schema.returnRequests.id, req.params.id))
      .limit(1);
    if (!ret) return reply.code(404).send({ error: 'not found' });
    if (ret.status !== 'requested' && ret.status !== 'approved') {
      return reply.code(409).send({ error: 'not_rejectable', status: ret.status });
    }

    await db.transaction(async (tx) => {
      await tx
        .update(schema.returnRequests)
        .set({
          status: 'rejected',
          staffNote: body.data.note ?? null,
          closedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.returnRequests.id, ret.id));
      await tx.insert(schema.orderEvents).values({
        orderId: ret.orderId,
        type: 'return_rejected',
        message: `Return rejected${body.data.note ? ` · ${body.data.note}` : ''}`,
        actor: staffOf(req).userId,
      });
    });
    return { ok: true };
  });

  /**
   * Goods are physically back. Sellable units go to stock; anything marked damaged is received
   * but deliberately not restocked, so inventory never counts unsellable returns as available.
   */
  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/receive', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        damagedItemIds: z.array(z.string().uuid()).optional(),
        note: z.string().max(500).optional(),
      })
      .safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid' });

    const [ret] = await db
      .select()
      .from(schema.returnRequests)
      .where(eq(schema.returnRequests.id, req.params.id))
      .limit(1);
    if (!ret) return reply.code(404).send({ error: 'not found' });
    if (ret.status === 'received' || ret.status === 'refunded') {
      return reply.code(409).send({ error: 'already_received', status: ret.status });
    }
    if (ret.status === 'rejected' || ret.status === 'cancelled') {
      return reply.code(409).send({ error: 'not_receivable', status: ret.status });
    }

    const damaged = new Set(body.data.damagedItemIds ?? []);
    const lines = await db
      .select()
      .from(schema.returnItems)
      .where(eq(schema.returnItems.returnId, ret.id));

    await db.transaction(async (tx) => {
      for (const line of lines) {
        const isDamaged = damaged.has(line.id);
        if (!isDamaged && line.variantId) await restock(tx, line.variantId, line.quantity);
        await tx
          .update(schema.returnItems)
          .set({ restocked: !isDamaged })
          .where(eq(schema.returnItems.id, line.id));
      }
      await tx
        .update(schema.returnRequests)
        .set({
          status: 'received',
          receivedAt: new Date(),
          staffNote: body.data.note ?? ret.staffNote,
          updatedAt: new Date(),
        })
        .where(eq(schema.returnRequests.id, ret.id));
      await tx.insert(schema.orderEvents).values({
        orderId: ret.orderId,
        type: 'return_received',
        message: `Return received · ${lines.length - damaged.size} restocked, ${damaged.size} damaged`,
        actor: staffOf(req).userId,
      });
    });
    return { ok: true };
  });

  // Settle the return. Same money bar as order refunds: owner/manager only.
  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/refund', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    if (staff.role !== 'owner' && staff.role !== 'manager') {
      return reply.code(403).send({ error: 'forbidden' });
    }
    const body = z
      .object({ amount: z.number().int().positive().optional() })
      .safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid' });

    const [ret] = await db
      .select()
      .from(schema.returnRequests)
      .where(eq(schema.returnRequests.id, req.params.id))
      .limit(1);
    if (!ret) return reply.code(404).send({ error: 'not found' });
    if (ret.status !== 'received') {
      return reply.code(409).send({ error: 'not_received', status: ret.status });
    }

    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, ret.orderId)).limit(1);
    if (!order) return reply.code(404).send({ error: 'order not found' });

    const amount = body.data.amount ?? ret.refundAmount;
    if (amount > order.totalAmount) return reply.code(400).send({ error: 'amount exceeds total' });

    const result = await issueRefund(
      {
        orderId: order.id,
        amount,
        reason: `Return · ${ret.reason}`,
        staffId: staff.userId,
        note: `return ${ret.id.slice(0, 8)}`,
      },
      { error: (err) => req.log.error(err) },
    );

    await db
      .update(schema.returnRequests)
      .set({ status: 'refunded', refundAmount: amount, closedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.returnRequests.id, ret.id));

    return { ok: true, ...result };
  });

  // ---------------- Discounts ----------------
  app.get('/v1/admin/discounts', async () => {
    if (!db) return [];
    return db.select().from(schema.discounts).orderBy(desc(schema.discounts.createdAt));
  });

  app.post('/v1/admin/discounts', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).max(120),
        code: z.string().trim().max(64).nullable().optional(),
        method: z.enum(['automatic', 'code']),
        type: z.enum(['percentage', 'fixed_amount', 'free_shipping', 'buy_x_get_y']),
        value: z.number().int().nonnegative().nullable().optional(),
        prepaidOnly: z.boolean().optional(),
        minSubtotalAmount: z.number().int().nonnegative().nullable().optional(),
        startsAt: z.string().datetime().nullable().optional(),
        endsAt: z.string().datetime().nullable().optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      const [row] = await db
        .insert(schema.discounts)
        .values({
          title: body.data.title,
          code: body.data.code ?? null,
          method: body.data.method,
          type: body.data.type,
          value: body.data.value ?? null,
          prepaidOnly: body.data.prepaidOnly ?? false,
          minSubtotalAmount: body.data.minSubtotalAmount ?? null,
          startsAt: body.data.startsAt ? new Date(body.data.startsAt) : null,
          endsAt: body.data.endsAt ? new Date(body.data.endsAt) : null,
          isActive: body.data.isActive ?? true,
        })
        .returning();
      invalidatePricingCache();
      return reply.code(201).send(row);
    } catch (err) {
      req.log.error(err);
      return reply.code(409).send({ error: 'could not create (code may already exist)' });
    }
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/discounts/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).max(120).optional(),
        value: z.number().int().nonnegative().nullable().optional(),
        prepaidOnly: z.boolean().optional(),
        minSubtotalAmount: z.number().int().nonnegative().nullable().optional(),
        startsAt: z.string().datetime().nullable().optional(),
        endsAt: z.string().datetime().nullable().optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const { startsAt, endsAt, ...rest } = body.data;
    const patch: Record<string, unknown> = { ...rest };
    if (startsAt !== undefined) patch.startsAt = startsAt ? new Date(startsAt) : null;
    if (endsAt !== undefined) patch.endsAt = endsAt ? new Date(endsAt) : null;
    await db.update(schema.discounts).set(patch).where(eq(schema.discounts.id, req.params.id));
    invalidatePricingCache();
    return { ok: true };
  });

  // ---------------- Staff (team) ----------------
  // List with joined profile info. View: owner/manager. Mutate: owner only (access control is
  // the single most sensitive action in the admin — kept tighter than everything else).
  app.get('/v1/admin/staff', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (staffOf(req).role === 'staff') return reply.code(403).send({ error: 'forbidden' });
    const rows = await db
      .select({
        userId: schema.staffMembers.userId,
        role: schema.staffMembers.role,
        isActive: schema.staffMembers.isActive,
        createdAt: schema.staffMembers.createdAt,
        email: schema.profiles.email,
        fullName: schema.profiles.fullName,
      })
      .from(schema.staffMembers)
      .leftJoin(schema.profiles, eq(schema.profiles.id, schema.staffMembers.userId))
      .orderBy(desc(schema.staffMembers.createdAt));
    return rows.map((r) => ({ ...r, name: r.fullName?.trim() || r.email || 'Unknown' }));
  });

  // Invite a staff member: create (or reuse) their Supabase login, then grant admin access.
  app.post('/v1/admin/staff', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (staffOf(req).role !== 'owner') return reply.code(403).send({ error: 'forbidden' });
    if (!supabaseAdmin) return reply.code(503).send({ error: 'auth not configured' });
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(8),
        role: z.enum(['owner', 'manager', 'staff']).default('staff'),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: body.data.email,
      password: body.data.password,
      email_confirm: true,
    });
    let userId = data?.user?.id;
    if (error) {
      const { data: list } = await supabaseAdmin.auth.admin.listUsers();
      userId = list?.users.find((u) => u.email === body.data.email)?.id;
      if (!userId) {
        req.log.error(error);
        return reply.code(409).send({ error: 'could_not_create_staff_user' });
      }
    }

    const [row] = await db
      .insert(schema.staffMembers)
      .values({ userId: userId!, role: body.data.role, isActive: true })
      .onConflictDoUpdate({
        target: schema.staffMembers.userId,
        set: { role: body.data.role, isActive: true },
      })
      .returning();
    return reply.code(201).send(row);
  });

  // Update a staff member's role / active flag — blocked from self-lockout and orphaning access.
  app.patch<{ Params: { userId: string } }>('/v1/admin/staff/:userId', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    if (staff.role !== 'owner') return reply.code(403).send({ error: 'forbidden' });
    const body = z
      .object({ role: z.enum(['owner', 'manager', 'staff']).optional(), isActive: z.boolean().optional() })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const targetId = req.params.userId;
    if (targetId === staff.userId && body.data.role && body.data.role !== 'owner') {
      return reply.code(400).send({ error: 'cannot demote yourself' });
    }
    if (targetId === staff.userId && body.data.isActive === false) {
      return reply.code(400).send({ error: 'cannot deactivate yourself' });
    }
    const losesOwner = (body.data.role && body.data.role !== 'owner') || body.data.isActive === false;
    if (losesOwner) {
      const [current] = await db
        .select()
        .from(schema.staffMembers)
        .where(eq(schema.staffMembers.userId, targetId))
        .limit(1);
      if (current?.role === 'owner' && (await activeOwnerCount(targetId)) === 0) {
        return reply.code(400).send({ error: 'at least one active owner is required' });
      }
    }
    await db.update(schema.staffMembers).set(body.data).where(eq(schema.staffMembers.userId, targetId));
    return { ok: true };
  });

  // Set a new password for a staff member who's locked out (they set their own from the account
  // menu normally — this is the owner-assisted path when that isn't possible).
  app.post<{ Params: { userId: string } }>('/v1/admin/staff/:userId/reset-password', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    if (staff.role !== 'owner') return reply.code(403).send({ error: 'forbidden' });
    if (!supabaseAdmin) return reply.code(503).send({ error: 'auth not configured' });
    const body = z.object({ password: z.string().min(8) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    const [current] = await db
      .select()
      .from(schema.staffMembers)
      .where(eq(schema.staffMembers.userId, req.params.userId))
      .limit(1);
    if (!current) return reply.code(404).send({ error: 'not found' });
    const { error } = await supabaseAdmin.auth.admin.updateUserById(req.params.userId, {
      password: body.data.password,
    });
    if (error) {
      req.log.error(error);
      return reply.code(400).send({ error: 'could_not_reset_password' });
    }
    return { ok: true };
  });

  // Revoke admin access — deletes the staff_members row only; the Supabase login is kept intact.
  app.delete<{ Params: { userId: string } }>('/v1/admin/staff/:userId', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    if (staff.role !== 'owner') return reply.code(403).send({ error: 'forbidden' });
    if (req.params.userId === staff.userId) return reply.code(400).send({ error: 'cannot remove yourself' });
    const [current] = await db
      .select()
      .from(schema.staffMembers)
      .where(eq(schema.staffMembers.userId, req.params.userId))
      .limit(1);
    if (!current) return reply.code(404).send({ error: 'not found' });
    if (current.role === 'owner' && (await activeOwnerCount(req.params.userId)) === 0) {
      return reply.code(400).send({ error: 'at least one active owner is required' });
    }
    await db.delete(schema.staffMembers).where(eq(schema.staffMembers.userId, req.params.userId));
    return reply.code(204).send();
  });

  // ---------------- Settings ----------------
  // Store config: GST, COD limits, shipping. View: any staff. Mutate: owner/manager (financial —
  // same bar as refunds).
  app.get('/v1/admin/settings', async () => {
    if (!db) return DEFAULT_SETTINGS;
    const rows = await db.select().from(schema.settings);
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value as Record<string, unknown>]));
    const [rate] = await db
      .select()
      .from(schema.shippingRates)
      .where(eq(schema.shippingRates.isActive, true))
      .limit(1);
    return {
      tax: { ...DEFAULT_SETTINGS.tax, ...(map.tax as object) },
      cod: { ...DEFAULT_SETTINGS.cod, ...(map.cod as object) },
      shipping: {
        rateAmount: rate?.rateAmount ?? DEFAULT_SETTINGS.shipping.rateAmount,
        freePrepaid: rate?.freePrepaid ?? DEFAULT_SETTINGS.shipping.freePrepaid,
      },
      seller: { ...DEFAULT_SETTINGS.seller, ...(map.seller as object) },
      returns: { ...DEFAULT_SETTINGS.returns, ...(map.returns as object) },
      customPrint: { ...DEFAULT_SETTINGS.customPrint, ...(map.customPrint as object) },
      // Surfaces the carrier wiring in the UI so staff can see why auto-booking is unavailable.
      delhivery: { configured: delhiveryConfigured, pickupLocation: delhiveryPickupLocation ?? null },
    };
  });

  app.patch('/v1/admin/settings', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    if (staff.role !== 'owner' && staff.role !== 'manager') return reply.code(403).send({ error: 'forbidden' });
    const body = z
      .object({
        tax: z.object({ gstRate: z.number().min(0).max(100), inclusive: z.boolean() }).partial().optional(),
        cod: z
          .object({
            enabled: z.boolean(),
            minOrderAmount: z.number().int().nonnegative(),
            maxOrderAmount: z.number().int().nonnegative(),
            advanceAmount: z.number().int().nonnegative(),
          })
          .partial()
          .optional(),
        shipping: z
          .object({ rateAmount: z.number().int().nonnegative(), freePrepaid: z.boolean() })
          .partial()
          .optional(),
        seller: z
          .object({
            name: z.string().max(120),
            // Blank is allowed (pre-registration); a non-blank value must be a real GSTIN, since
            // Delhivery rejects the consignment rather than warning us.
            gstin: z.string().max(15).refine((g) => !g || isValidGstin(g), 'invalid GSTIN'),
            addressLine1: z.string().max(200),
            addressLine2: z.string().max(200),
            city: z.string().max(80),
            state: z.string().max(80),
            pincode: z.string().max(6),
            phone: z.string().max(20),
            returnAddressLine1: z.string().max(200),
            returnCity: z.string().max(80),
            returnState: z.string().max(80),
            returnPincode: z.string().max(6),
          })
          .partial()
          .optional(),
        returns: z
          .object({ windowDays: z.number().int().min(0).max(90), enabled: z.boolean() })
          .partial()
          .optional(),
        customPrint: z
          .object({
            singleSideSurchargeAmount: z.number().int().nonnegative(),
            bothSidesSurchargeAmount: z.number().int().nonnegative(),
          })
          .partial()
          .optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });

    for (const key of ['tax', 'cod', 'seller', 'returns', 'customPrint'] as const) {
      const patch = body.data[key];
      if (!patch) continue;
      const [existing] = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
      const merged = { ...(existing?.value as object), ...patch };
      await db
        .insert(schema.settings)
        .values({ key, value: merged, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: merged, updatedAt: new Date() } });
    }
    if (body.data.shipping) {
      const [rate] = await db
        .select()
        .from(schema.shippingRates)
        .where(eq(schema.shippingRates.isActive, true))
        .limit(1);
      if (rate) {
        await db.update(schema.shippingRates).set(body.data.shipping).where(eq(schema.shippingRates.id, rate.id));
      } else {
        await db.insert(schema.shippingRates).values({
          name: 'Standard',
          rateAmount: body.data.shipping.rateAmount ?? DEFAULT_SETTINGS.shipping.rateAmount,
          freePrepaid: body.data.shipping.freePrepaid ?? DEFAULT_SETTINGS.shipping.freePrepaid,
          isActive: true,
        });
      }
    }
    invalidatePricingCache();
    return { ok: true };
  });

  // ---------------- Content: pages ----------------
  const pageInput = z.object({
    slug: z
      .string()
      .min(1)
      .regex(/^[a-z0-9-]+$/, 'slug must be lowercase, digits and hyphens'),
    title: z.string().min(1).max(160),
    body: z.string().nullable().optional(),
    seoTitle: z.string().max(160).nullable().optional(),
    seoDescription: z.string().max(300).nullable().optional(),
    status: z.enum(['draft', 'published']).default('draft'),
    // 'page' renders at /policies/<slug>, 'article' at /journal/<slug>.
    type: z.enum(['page', 'article']).default('page'),
    excerpt: z.string().max(300).nullable().optional(),
    coverImage: z.string().nullable().optional(),
    // Accepted as an ISO string from the form's date input; stored as a timestamp.
    publishedAt: z.coerce.date().nullable().optional(),
  });

  /**
   * An article that goes live without a date would sort to the bottom of the journal and
   * render an empty byline, so stamp the moment of first publication if the editor did not
   * choose one. Only ever fills a blank — re-publishing an article that already has a date
   * must not move it back to the top of the index.
   */
  function withPublishDate<T extends Partial<z.infer<typeof pageInput>>>(
    input: T,
    existing?: { publishedAt: Date | null; type: string } | null,
  ): T {
    const type = input.type ?? existing?.type;
    if (type !== 'article' || input.status !== 'published') return input;
    if (input.publishedAt || existing?.publishedAt) return input;
    return { ...input, publishedAt: new Date() };
  }

  app.get('/v1/admin/pages', async () => {
    if (!db) return [];
    return db.select().from(schema.pages).orderBy(schema.pages.slug);
  });

  app.get<{ Params: { id: string } }>('/v1/admin/pages/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [page] = await db.select().from(schema.pages).where(eq(schema.pages.id, req.params.id)).limit(1);
    if (!page) return reply.code(404).send({ error: 'not found' });
    return page;
  });

  app.post('/v1/admin/pages', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = pageInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      const [row] = await db.insert(schema.pages).values(withPublishDate(body.data)).returning();
      return reply.code(201).send(row);
    } catch (err) {
      req.log.error(err);
      return reply.code(409).send({ error: 'could not create (slug may already exist)' });
    }
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/pages/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = pageInput.partial().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    // Read the row first: whether this edit is the one that first publishes an article
    // depends on what is already stored, and a PATCH may not restate `type` at all.
    const [existing] = await db
      .select({ publishedAt: schema.pages.publishedAt, type: schema.pages.type })
      .from(schema.pages)
      .where(eq(schema.pages.id, req.params.id))
      .limit(1);
    await db
      .update(schema.pages)
      .set({ ...withPublishDate(body.data, existing), updatedAt: new Date() })
      .where(eq(schema.pages.id, req.params.id));
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/pages/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    await db.delete(schema.pages).where(eq(schema.pages.id, req.params.id));
    return reply.code(204).send();
  });

  // ---------------- Content: homepage blocks ----------------
  const contentBlockInput = z.object({
    key: z.string().min(1).max(80),
    type: z.string().min(1).max(40),
    data: z.unknown(),
    isActive: z.boolean().optional(),
    position: z.number().int().optional(),
  });

  app.get('/v1/admin/content-blocks', async () => {
    if (!db) return [];
    return db.select().from(schema.contentBlocks).orderBy(schema.contentBlocks.position);
  });

  app.post('/v1/admin/content-blocks', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = contentBlockInput.safeParse(req.body);
    if (!body.success || body.data.data === undefined) return reply.code(400).send({ error: 'invalid' });
    const [row] = await db
      .insert(schema.contentBlocks)
      .values({
        key: body.data.key,
        type: body.data.type,
        data: body.data.data as object,
        isActive: body.data.isActive ?? true,
        position: body.data.position ?? 0,
      })
      .returning();
    return reply.code(201).send(row);
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/content-blocks/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = contentBlockInput.partial().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const patch: Record<string, unknown> = { ...body.data };
    if (body.data.data !== undefined) patch.data = body.data.data as object;
    await db.update(schema.contentBlocks).set(patch).where(eq(schema.contentBlocks.id, req.params.id));
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/content-blocks/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    await db.delete(schema.contentBlocks).where(eq(schema.contentBlocks.id, req.params.id));
    return reply.code(204).send();
  });

  // ---------- reviews (moderation) ----------

  /**
   * Moderation queue. Defaults to 'pending' because that is the only status that needs
   * a decision — reviews from verified purchasers are auto-approved on submit and only
   * show up here when explicitly filtered for.
   */
  app.get<{ Querystring: { status?: string; productId?: string } }>(
    '/v1/admin/reviews',
    async (req) => {
      if (!db) return [];
      const valid = schema.reviewStatus.enumValues;
      const isValidStatus = (s: string): s is (typeof valid)[number] =>
        (valid as readonly string[]).includes(s);
      const filters = [];
      const status = req.query.status;
      if (status && status !== 'all' && isValidStatus(status)) {
        filters.push(eq(schema.productReviews.status, status));
      }
      if (req.query.productId) {
        filters.push(eq(schema.productReviews.productId, req.query.productId));
      }
      return db
        .select({
          id: schema.productReviews.id,
          productId: schema.productReviews.productId,
          productTitle: schema.products.title,
          productHandle: schema.products.handle,
          customerId: schema.productReviews.customerId,
          authorName: schema.productReviews.authorName,
          authorEmail: schema.profiles.email,
          rating: schema.productReviews.rating,
          title: schema.productReviews.title,
          body: schema.productReviews.body,
          isVerifiedPurchase: schema.productReviews.isVerifiedPurchase,
          status: schema.productReviews.status,
          staffReply: schema.productReviews.staffReply,
          staffReplyAt: schema.productReviews.staffReplyAt,
          createdAt: schema.productReviews.createdAt,
        })
        .from(schema.productReviews)
        .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
        .leftJoin(schema.profiles, eq(schema.productReviews.customerId, schema.profiles.id))
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(schema.productReviews.createdAt))
        .limit(200);
    },
  );

  /** Counts per status — drives the queue badge without pulling every row. */
  app.get('/v1/admin/reviews/counts', async () => {
    if (!db) return { pending: 0, approved: 0, rejected: 0 };
    const rows = await db
      .select({ status: schema.productReviews.status, n: sql<number>`count(*)::int` })
      .from(schema.productReviews)
      .groupBy(schema.productReviews.status);
    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  });

  const reviewPatch = z.object({
    status: z.enum(schema.reviewStatus.enumValues).optional(),
    staffReply: z.string().trim().max(2000).nullable().optional(),
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/reviews/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = reviewPatch.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (body.data.status) patch.status = body.data.status;
    if (body.data.staffReply !== undefined) {
      const reply_ = body.data.staffReply?.trim() || null;
      patch.staffReply = reply_;
      // Clearing the reply clears its timestamp too, so the storefront never renders
      // a reply date with no reply under it.
      patch.staffReplyAt = reply_ ? new Date() : null;
    }

    const [row] = await db
      .update(schema.productReviews)
      .set(patch)
      .where(eq(schema.productReviews.id, req.params.id))
      .returning();
    if (!row) return reply.code(404).send({ error: 'not found' });
    return row;
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/reviews/:id', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    await db.delete(schema.productReviews).where(eq(schema.productReviews.id, req.params.id));
    return reply.code(204).send();
  });

  // ---------- notifications (admin activity feed) ----------

  const ACTIVITY_TYPES = [
    'order_placed',
    'order_cancelled',
    'return_requested',
    'review_submitted',
    'customer_signup',
    'newsletter_signup',
    'message_failed',
  ] as const;

  const feedQuery = z.object({
    limit: z.coerce.number().int().min(1).max(200).optional(),
    /** Comma-separated ActivityType list; anything unrecognised is dropped, not an error. */
    types: z.string().optional(),
  });

  /**
   * Everything that happened on the storefront, newest first, with this staff member's read
   * state applied. Read state is per-person, so this is never cacheable across users.
   */
  app.get<{ Querystring: { limit?: string; types?: string } }>(
    '/v1/admin/notifications',
    async (req, reply) => {
      const q = feedQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });

      const requested = (q.data.types ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter((t): t is ActivityType => (ACTIVITY_TYPES as readonly string[]).includes(t));

      return buildActivityFeed(staffOf(req).userId, {
        limit: q.data.limit,
        types: requested,
      });
    },
  );

  const readBody = z.object({ keys: z.array(z.string().min(1).max(200)).max(500) });

  /** Mark specific items read — what clicking a single notification does. */
  app.post('/v1/admin/notifications/read', async (req, reply) => {
    const body = readBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    await markNotificationsRead(staffOf(req).userId, body.data.keys);
    return reply.code(204).send();
  });

  /** Mark everything read by moving this staff member's watermark to now. */
  app.post('/v1/admin/notifications/read-all', async (req) => {
    const seenAt = await markAllNotificationsRead(staffOf(req).userId);
    return { seenAt };
  });

  // --- Custom-print design review queue (Backend §16) ---

  /** Pending (default)/approved/rejected designs, oldest first, with whatever order they ended up on. */
  app.get<{ Querystring: { status?: string } }>('/v1/admin/design-assets', async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const status = (['pending', 'approved', 'rejected'] as const).includes(
      req.query.status as 'pending' | 'approved' | 'rejected',
    )
      ? (req.query.status as 'pending' | 'approved' | 'rejected')
      : 'pending';

    const rows = await db
      .select({ asset: schema.designAssets, orderItem: schema.orderItems, order: schema.orders })
      .from(schema.designAssets)
      .leftJoin(schema.orderItems, eq(schema.orderItems.designAssetId, schema.designAssets.id))
      .leftJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
      .where(eq(schema.designAssets.status, status))
      .orderBy(schema.designAssets.createdAt);

    // One signed URL per row, in parallel — this is a staff-only, low-traffic page, but there's
    // no reason to serialize Storage API calls that don't depend on each other.
    const previewUrls = await Promise.all(
      rows.map((r) => signDesignUrl(r.asset.storagePath, ADMIN_PREVIEW_TTL_SECONDS)),
    );
    return rows.map((r, i) => ({
      id: r.asset.id,
      status: r.asset.status,
      width: r.asset.width,
      height: r.asset.height,
      originalFilename: r.asset.originalFilename,
      createdAt: r.asset.createdAt,
      previewUrl: previewUrls[i],
      orderId: r.order?.id ?? null,
      orderNumber: r.order?.orderNumber ?? null,
      variantTitle: r.orderItem?.variantTitle ?? null,
      placement: r.orderItem?.placement ?? null,
    }));
  });

  /** Approve/reject a design before it goes to print. */
  app.patch<{ Params: { id: string } }>('/v1/admin/design-assets/:id', async (req, reply) => {
    const body = z.object({ status: z.enum(['approved', 'rejected']) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const row = await setDesignAssetStatus(req.params.id, body.data.status, staffOf(req).userId);
    if (!row) return reply.code(404).send({ error: 'not found' });
    return row;
  });
}
