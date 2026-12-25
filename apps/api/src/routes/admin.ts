import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requirePermission, requireRoutePermission, requireStaff, type StaffContext } from '../lib/auth';
import { cleanTabs, effectiveTabs, isPermission, type Permission } from '../lib/permissions';
import { auditAfter, auditInTx } from '../lib/audit';
import {
  buildActivityFeed,
  markAllNotificationsRead,
  markNotificationsRead,
  type ActivityType,
} from '../lib/activity';
import { fulfilmentHold, serializeOrder } from '../lib/orders';
import { invalidatePricingCache } from '../lib/pricing';
import {
  InventoryError,
  adjustFromProductForm,
  commitStock,
  releaseStock,
  reserveShortfall,
  restock,
  returnDamaged,
} from '../lib/inventory';
import { heldUnits, orderStockState } from '../lib/inventory-rules';
import { razorpay, razorpayConfigured } from '../lib/razorpay';
import { activeCarrier, carrierByName, carrierCanBook, trackableCarrierNames } from '../lib/carrier';
import { syncOrderTracking } from '../lib/tracking';
import { isPhoneOptedOut, listOrderNotifications, notifyOrderEvent, notifyOrderEventDetached } from '../lib/notifications';
import { consentsByCode } from '../lib/consent'; // consent (Keva-owned, see CONSENT.md)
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
  shipmentLines,
  type ShippingAddressJson,
} from '../lib/shipment';
import { supabaseAdmin } from '../lib/supabase';
import { brand } from '../lib/brand';
import { catalogProfile } from '../lib/catalog-profile';
import { perm, staffOf } from '../lib/admin-route';
import { activityTypesFor, feedTypes, searchSectionsFor } from '../lib/activity-access';
import { checkTabsChange, tabsInput } from '../lib/staff-access';
import { inventoryAdminRoutes } from './admin-inventory';
import { reportAdminRoutes } from './admin-reports';
import { prescriptionAdminRoutes } from './admin-prescriptions';
import { reconciliationAdminRoutes } from './admin-reconciliation';
import { featureFlagAdminRoutes } from './admin-features';
import { whatsappAdminRoutes } from './admin-whatsapp';
import { franchiseAdminRoutes } from './admin-franchise'; // franchise (client module, see FRANCHISE.md)
import { consultationAdminRoutes } from './admin-consultation'; // consultation (client module, see CONSULTATION.md)
import { appointmentAdminRoutes } from './admin-appointments';
import { yogaAdminRoutes } from './admin-yoga'; // yoga (client module, see YOGA.md)
import { FOREIGN_MEDIA_ERROR, foreignMediaUrls } from '../lib/media-url';

/** Orders with a carrier booking mid-flight — blocks a double-click from minting two waybills. */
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every path parameter in this plugin (`:id`, `:userId`) is a uuid primary key. Rejecting
 * anything else up front turns a malformed id into a 400 instead of a Postgres cast error (500)
 * and keeps arbitrary strings out of queries and audit rows. A new non-uuid parameter must use a
 * name other than `id` that does not end in `Id`.
 */
async function requireUuidParams(req: FastifyRequest, reply: FastifyReply) {
  const params = (req.params ?? {}) as Record<string, unknown>;
  for (const [name, value] of Object.entries(params)) {
    if (!/(^id|Id)$/.test(name)) continue;
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
      return reply.code(400).send({ error: 'invalid', field: name });
    }
  }
}

/** Cap on free-text search input — long patterns cost ILIKE scans and serve no admin need. */
const SEARCH_MAX = 100;

const variantInput = z.object({
  id: z.string().uuid().optional(),
  option1: z.string().nullable().optional(),
  option2: z.string().nullable().optional(),
  option3: z.string().nullable().optional(),
  priceAmount: z.number().int().nonnegative(),
  compareAtAmount: z.number().int().nonnegative().nullable().optional(),
  sku: z.string().nullable().optional(),
  /**
   * The stock figure typed in the form (total available across locations), sent only when the user
   * edited it. Absent leaves stock as it is. For an existing variant it comes with
   * `loadedAvailable`, the figure the form showed, and the difference is applied (store-operations §2).
   */
  available: z.number().int().nonnegative().optional(),
  /** The available total the form loaded. Required with `available` for an existing variant; a new one starts at 0. */
  loadedAvailable: z.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
  // Shipping/customs — drives what we declare to the carrier (weight + volumetric billing).
  weightGrams: z.number().int().positive().max(50000).nullable().optional(),
  lengthCm: z.number().int().positive().max(200).nullable().optional(),
  breadthCm: z.number().int().positive().max(200).nullable().optional(),
  heightCm: z.number().int().positive().max(200).nullable().optional(),
  hsnCode: z.string().max(12).nullable().optional(),
  // Stock management (docs/store-operations.md §1). Paise per unit; never shown to customers.
  costAmount: z.number().int().nonnegative().max(1_000_000_000).nullable().optional(),
  /** Null uses settings.inventory.lowStockThreshold. */
  lowStockThreshold: z.number().int().nonnegative().max(1_000_000).nullable().optional(),
  trackBatches: z.boolean().optional(),
});

/**
 * A product's GST rate in basis points (1800 = 18%), 0–40%: every slab including 3% and 40%.
 * Null uses the store rate (store-operations §3).
 */
const taxRateBpsInput = z.number().int().min(0).max(4000).nullable().optional();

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

/**
 * Stock-management columns. An absent field leaves an existing variant's value as it is; a new
 * variant tracks batches when the store's catalogue profile says so, unless the form says otherwise.
 */
function stockFieldsOf(v: z.infer<typeof variantInput>, isNew: boolean) {
  return {
    costAmount: v.costAmount,
    lowStockThreshold: v.lowStockThreshold,
    trackBatches: v.trackBatches ?? (isNew ? (catalogProfile.defaults.trackBatches ?? false) : undefined),
  };
}

/**
 * Batch tracking can be switched from the product form only while it changes nothing on the
 * shelf: on, with no units on hand; off, with no lot holding units. Otherwise the lots would stop
 * adding up to on-hand, so the switch belongs on the inventory page, which records an opening lot
 * (PATCH /v1/admin/inventory/:variantId). Returns the refusal for the first variant that cannot
 * switch, or null.
 */
async function trackBatchesRefusal(
  changes: { variantId: string; trackBatches: boolean }[],
): Promise<{ error: 'opening_batch_required' | 'batches_hold_stock'; variantId: string } | null> {
  if (!db || !changes.length) return null;
  const ids = changes.map((c) => c.variantId);
  const [levels, lots] = await Promise.all([
    db
      .select({ variantId: schema.inventoryLevels.variantId, onHand: schema.inventoryLevels.onHand })
      .from(schema.inventoryLevels)
      .where(inArray(schema.inventoryLevels.variantId, ids)),
    db
      .select({ variantId: schema.inventoryBatches.variantId, quantity: schema.inventoryBatches.quantity })
      .from(schema.inventoryBatches)
      .where(inArray(schema.inventoryBatches.variantId, ids)),
  ]);
  for (const c of changes) {
    if (c.trackBatches && levels.some((l) => l.variantId === c.variantId && l.onHand > 0)) {
      return { error: 'opening_batch_required', variantId: c.variantId };
    }
    if (!c.trackBatches && lots.some((b) => b.variantId === c.variantId && b.quantity > 0)) {
      return { error: 'batches_hold_stock', variantId: c.variantId };
    }
  }
  return null;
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
  /**
   * GST in basis points; null uses the store rate (store-operations §3). Setting one changes what
   * customers are charged, so it needs 'settings.payment' (owner).
   */
  taxRateBps: taxRateBpsInput,
  /** Prescription-only: enforced at checkout only when the store's prescription gate is on. */
  rxRequired: z.boolean().optional(),
  variants: z.array(variantInput).min(1),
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
 * The product form's stock edit for one variant: `available` (typed) less `loadedAvailable` (what
 * the form showed) is applied at the default location as an 'adjust' movement through
 * lib/inventory.ts, so units orders took while the form was open stay taken and the ledger records
 * the change. Refused with InventoryError 'stock_changed' if the change would take stock below
 * zero, and 'batch_tracked' for a batch-tracked variant. Skipped when the form sends no
 * `available` (a field the user did not edit, or a batch-tracked variant). Used by product create;
 * the variants PUT makes the same change inside its own transaction.
 */
async function setVariantStock(variantId: string, available: number, loadedAvailable: number, actorUserId: string) {
  await db!.transaction((tx) =>
    adjustFromProductForm(tx, variantId, { available, loadedAvailable }, { actorUserId, referenceType: 'manual' }),
  );
}

const DEFAULT_SETTINGS = {
  tax: { gstRate: 5, inclusive: true },
  cod: { enabled: true, minOrderAmount: 20000, maxOrderAmount: 500000, advanceAmount: 20000 },
  shipping: { rateAmount: 19900, freePrepaid: true },
  seller: DEFAULT_SELLER,
  returns: { windowDays: 7, enabled: true },
};

/**
 * Staff password policy. 12+ characters because a staff login reaches refunds and customer data;
 * at most 72 because bcrypt (Supabase Auth's hash) silently ignores everything past 72 bytes, so
 * a longer password would only look stronger than it is.
 */
const STAFF_PASSWORD = z.string().min(12).max(72);

/**
 * Supabase Auth user id for an email. The admin API has no lookup by email, so this pages
 * through listUsers; bounded so a very large user base cannot turn one invite into a crawl.
 */
async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  if (!supabaseAdmin) return null;
  const perPage = 1000;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error || !data) return null;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < perPage) return null;
  }
  return null;
}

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
  // A route without a declared permission would be open to every staff role. Refuse to start
  // instead: this hook runs as each route below is registered, so the mistake surfaces at boot
  // (and in permissions.test.ts), never in production traffic.
  app.addHook('onRoute', (route) => {
    const permission = (route.config as { permission?: unknown } | undefined)?.permission;
    if (!isPermission(permission)) {
      const methods = Array.isArray(route.method) ? route.method.join(',') : route.method;
      throw new Error(`admin route ${methods} ${route.url} must declare config.permission (lib/permissions.ts)`);
    }
  });
  // Order matters: who you are (and MFA), then whether your role may do this, then input shape.
  app.addHook('preHandler', requireStaff);
  app.addHook('preHandler', requireRoutePermission);
  app.addHook('preHandler', requireUuidParams);

  // Route modules registered here inherit the hooks above (auth + MFA, permission, uuid params,
  // and the boot-time permission declaration check).
  await app.register(inventoryAdminRoutes);
  await app.register(reportAdminRoutes);
  await app.register(prescriptionAdminRoutes);
  await app.register(reconciliationAdminRoutes);
  await app.register(featureFlagAdminRoutes);
  await app.register(whatsappAdminRoutes);
  await app.register(appointmentAdminRoutes);
  await app.register(yogaAdminRoutes); // yoga (client module, see YOGA.md)
  await app.register(franchiseAdminRoutes); // franchise (client module, see FRANCHISE.md)
  await app.register(consultationAdminRoutes); // consultation (client module, see CONSULTATION.md)

  // Current staff member's identity + role — lets the admin UI gate owner/manager-only actions.
  app.get('/v1/admin/me', perm('self.use'), async (req) => {
    const staff = staffOf(req);
    if (!db) return { ...staff, tabs: effectiveTabs(staff) };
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
      /** The tabs this member sees, resolved (owner and "every tab" included), in sidebar order. */
      tabs: effectiveTabs(staff),
    };
  });

  // Global search — products, collections, orders, customers (for the ⌘K palette). Open to every
  // member; each section runs only when their role and tabs allow it (lib/activity-access.ts).
  app.get<{ Querystring: { q?: string } }>('/v1/admin/search', perm('self.use'), async (req, reply) => {
    const empty = { products: [], collections: [], orders: [], customers: [] };
    const q = (req.query.q ?? '').trim();
    if (q.length > SEARCH_MAX) return reply.code(400).send({ error: 'query too long', max: SEARCH_MAX });
    if (!db || q.length < 1) return empty;
    const like = `%${q}%`;
    const allowed = searchSectionsFor(staffOf(req));
    const none = Promise.resolve([] as never[]);

    const [products, collections, orders, customers] = await Promise.all([
      !allowed.products ? none : db
        .select({
          id: schema.products.id,
          title: schema.products.title,
          handle: schema.products.handle,
          status: schema.products.status,
        })
        .from(schema.products)
        .where(or(ilike(schema.products.title, like), ilike(schema.products.handle, like)))
        .limit(6),
      !allowed.collections ? none : db
        .select({
          id: schema.collections.id,
          title: schema.collections.title,
          handle: schema.collections.handle,
        })
        .from(schema.collections)
        .where(or(ilike(schema.collections.title, like), ilike(schema.collections.handle, like)))
        .limit(6),
      !allowed.orders ? none : db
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
      !allowed.customers ? none : db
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
  app.get('/v1/admin/products', perm('catalog.read'), async () => {
    if (!db) return [];
    // Only the columns the list renders: `description` is admin-authored HTML and was the bulk of
    // every row's payload for a page that never shows it.
    const prods = await db
      .select({
        id: schema.products.id,
        title: schema.products.title,
        handle: schema.products.handle,
        status: schema.products.status,
        productType: schema.products.productType,
        vendor: schema.products.vendor,
        category: schema.products.category,
      })
      .from(schema.products)
      .orderBy(desc(schema.products.createdAt))
      .limit(200);
    if (!prods.length) return [];
    const ids = prods.map((p) => p.id);
    // Variants and their stock rows both key off the product ids already in hand, so they are
    // read together (the stock read joins through variants) instead of one after the other.
    const [vars, inv] = await Promise.all([
      db
        .select({ id: schema.variants.id, productId: schema.variants.productId, priceAmount: schema.variants.priceAmount })
        .from(schema.variants)
        .where(inArray(schema.variants.productId, ids)),
      db
        .select({ variantId: schema.inventoryLevels.variantId, available: schema.inventoryLevels.available })
        .from(schema.inventoryLevels)
        .innerJoin(schema.variants, eq(schema.variants.id, schema.inventoryLevels.variantId))
        .where(inArray(schema.variants.productId, ids)),
    ]);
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

  app.get<{ Params: { id: string } }>('/v1/admin/products/:id', perm('catalog.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, req.params.id))
      .limit(1);
    if (!product) return reply.code(404).send({ error: 'not found' });
    // Every child read keys off product.id alone, so they go out together: one round trip
    // instead of five in sequence (the stock read reaches its variants through a join).
    const [variants, inv, mfs, cps, mediaRows] = await Promise.all([
      db
        .select()
        .from(schema.variants)
        .where(eq(schema.variants.productId, product.id))
        .orderBy(schema.variants.position),
      db
        .select({ variantId: schema.inventoryLevels.variantId, available: schema.inventoryLevels.available })
        .from(schema.inventoryLevels)
        .innerJoin(schema.variants, eq(schema.variants.id, schema.inventoryLevels.variantId))
        .where(eq(schema.variants.productId, product.id)),
      db
        .select()
        .from(schema.productMetafields)
        .where(
          and(
            eq(schema.productMetafields.productId, product.id),
            eq(schema.productMetafields.namespace, 'category'),
          ),
        ),
      db
        .select({ collectionId: schema.collectionProducts.collectionId })
        .from(schema.collectionProducts)
        .where(eq(schema.collectionProducts.productId, product.id)),
      db
        .select()
        .from(schema.productMedia)
        .where(eq(schema.productMedia.productId, product.id))
        .orderBy(schema.productMedia.position),
    ]);
    const availByVariant = new Map<string, number>();
    for (const l of inv) availByVariant.set(l.variantId, (availByVariant.get(l.variantId) ?? 0) + l.available);
    const metafields: Record<string, string[]> = {};
    for (const m of mfs) metafields[m.key] = Array.isArray(m.value) ? (m.value as string[]) : [];
    return {
      ...product,
      variants: variants.map((v) => ({ ...v, available: availByVariant.get(v.id) ?? 0 })),
      metafields,
      collectionIds: cps.map((c) => c.collectionId),
      media: mediaRows.map((m) => ({ color: m.color, url: m.storagePath, alt: m.alt })),
    };
  });

  // Create product + options + variants + inventory.
  app.post('/v1/admin/products', perm('product.create'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const parsed = productInput.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid', details: parsed.error.flatten() });
    }
    const input = parsed.data;
    // New images must come from the store's own media storage (see lib/media-url.ts).
    const foreign = foreignMediaUrls((input.media ?? []).map((m) => m.url));
    if (foreign.length) return reply.code(400).send({ ...FOREIGN_MEDIA_ERROR, urls: foreign });
    // The GST rate decides what customers are charged: setting one is an owner decision
    // (settings.payment), like the store rate. A manager's product uses the store rate.
    if (input.taxRateBps != null && !(await requirePermission(req, reply, 'settings.payment'))) return reply;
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
          taxRateBps: input.taxRateBps ?? null,
          rxRequired: input.rxRequired ?? false,
        })
        .returning();
      if (!product) return reply.code(500).send({ error: 'insert failed' });

      await db
        .insert(schema.productOptions)
        .values(catalogProfile.options.map((axis, position) => ({ productId: product.id, name: axis.name, position })));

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
            ...stockFieldsOf(v, true),
          })
          .returning();
        if (!variant) continue;
        // A new variant holds no stock yet: the typed figure is its opening stock.
        if (loc && v.available !== undefined) await setVariantStock(variant.id, v.available, 0, staffOf(req).userId);
      }
      return reply.code(201).send({ id: product.id });
    } catch (err) {
      if (err instanceof InventoryError) return reply.code(err.status).send(err.body());
      req.log.error(err);
      return reply.code(409).send({ error: 'could not create (handle may already exist)' });
    }
  });

  // Update product fields / status.
  app.patch<{ Params: { id: string } }>('/v1/admin/products/:id', perm('product.update'), async (req, reply) => {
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
        taxRateBps: taxRateBpsInput,
        rxRequired: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });

    const { metafields, collectionIds, tags, media, ...fields } = body.data;
    // New images must come from the store's own media storage; images the product already has stay allowed.
    if (media?.length) {
      const current = await db
        .select({ url: schema.productMedia.storagePath })
        .from(schema.productMedia)
        .where(eq(schema.productMedia.productId, req.params.id));
      const foreign = foreignMediaUrls(
        media.map((m) => m.url),
        current.map((c) => c.url),
      );
      if (foreign.length) return reply.code(400).send({ ...FOREIGN_MEDIA_ERROR, urls: foreign });
    }
    const patch: Record<string, unknown> = { ...fields, updatedAt: new Date() };
    if (tags !== undefined) patch.tags = cleanTags(tags) ?? [];
    if (fields.status === 'active') patch.publishedAt = new Date();

    // The GST rate changes what customers are charged and the prescription flag what checkout
    // demands, so a change to either is audited with the value it replaced.
    const [compliance] =
      fields.taxRateBps !== undefined || fields.rxRequired !== undefined
        ? await db
            .select({ taxRateBps: schema.products.taxRateBps, rxRequired: schema.products.rxRequired })
            .from(schema.products)
            .where(eq(schema.products.id, req.params.id))
            .limit(1)
        : [];
    // Changing the GST rate, or lifting the prescription requirement, is an owner decision
    // (settings.payment). Sending the current values back (the form always does) needs nothing
    // more than product.update, and so does turning prescription-only on.
    if (
      compliance &&
      ((fields.taxRateBps !== undefined && fields.taxRateBps !== compliance.taxRateBps) ||
        (fields.rxRequired === false && compliance.rxRequired)) &&
      !(await requirePermission(req, reply, 'settings.payment'))
    ) {
      return reply;
    }

    await db.update(schema.products).set(patch).where(eq(schema.products.id, req.params.id));
    await replaceCategoryMetafields(req.params.id, metafields);
    await replaceCollections(req.params.id, collectionIds);
    await replaceMedia(req.params.id, media);
    if (
      compliance &&
      ((fields.taxRateBps !== undefined && fields.taxRateBps !== compliance.taxRateBps) ||
        (fields.rxRequired !== undefined && fields.rxRequired !== compliance.rxRequired))
    ) {
      await auditAfter(req, {
        action: 'product.update',
        entityType: 'product',
        entityId: req.params.id,
        changes: {
          before: compliance,
          after: {
            taxRateBps: fields.taxRateBps === undefined ? compliance.taxRateBps : fields.taxRateBps,
            rxRequired: fields.rxRequired ?? compliance.rxRequired,
          },
        },
      });
    }
    return { ok: true };
  });

  // Sync variants + stock for an existing product (add / edit / remove + set sellable stock).
  app.put<{ Params: { id: string } }>('/v1/admin/products/:id/variants', perm('product.update'), async (req, reply) => {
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

    // Refused before anything is written, so a blocked batch-tracking switch leaves the product as it was.
    const existingById = new Map(existing.map((v) => [v.id, v]));
    const batchRefusal = await trackBatchesRefusal(
      parsed.data.variants.flatMap((v) => {
        const cur = v.id ? existingById.get(v.id) : undefined;
        return cur && v.trackBatches !== undefined && v.trackBatches !== cur.trackBatches
          ? [{ variantId: cur.id, trackBatches: v.trackBatches }]
          : [];
      }),
    );
    if (batchRefusal) return reply.code(409).send(batchRefusal);

    // An edited stock figure on an existing variant is applied as a change from the figure the
    // form loaded, so it must say what that was. Checked before anything is written.
    const unanchored = parsed.data.variants.find(
      (v) => v.id && existingIds.has(v.id) && v.available !== undefined && v.loadedAvailable === undefined,
    );
    if (unanchored) return reply.code(400).send({ error: 'invalid', field: 'loadedAvailable', variantId: unanchored.id });

    // One transaction: stock edits are applied as changes, so a save that failed half-way must
    // leave nothing behind, or saving again would apply the earlier variants' changes twice.
    const actorUserId = staffOf(req).userId;
    try {
      await db.transaction(async (tx) => {
        // Remove variants dropped from the payload — null out order history, drop cart lines, delete.
        const toDelete = existing.filter((v) => !keepIds.has(v.id)).map((v) => v.id);
        if (toDelete.length) {
          await tx.update(schema.orderItems).set({ variantId: null }).where(inArray(schema.orderItems.variantId, toDelete));
          await tx.delete(schema.cartItems).where(inArray(schema.cartItems.variantId, toDelete));
          await tx.delete(schema.variants).where(inArray(schema.variants.id, toDelete)); // inventory cascades
        }

        // Stock changes are applied after the rows are written, in variant-id order (the lock order
        // checkout and payment use), so this save cannot deadlock with a checkout of the same variants.
        const stock: { variantId: string; available: number; loadedAvailable: number }[] = [];
        for (let i = 0; i < parsed.data.variants.length; i++) {
          const v = parsed.data.variants[i]!;
          if (v.id && existingIds.has(v.id)) {
            await tx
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
                ...stockFieldsOf(v, false),
              })
              .where(eq(schema.variants.id, v.id));
            if (loc && v.available !== undefined) {
              stock.push({ variantId: v.id, available: v.available, loadedAvailable: v.loadedAvailable ?? 0 });
            }
          } else {
            const [nv] = await tx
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
                ...stockFieldsOf(v, true),
              })
              .returning();
            // A new variant holds no stock yet: the typed figure is its opening stock.
            if (nv && loc && v.available !== undefined) {
              stock.push({ variantId: nv.id, available: v.available, loadedAvailable: 0 });
            }
          }
        }
        stock.sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));
        for (const { variantId, ...change } of stock) {
          await adjustFromProductForm(tx, variantId, change, { actorUserId, referenceType: 'manual' });
        }
      });
    } catch (err) {
      if (err instanceof InventoryError) return reply.code(err.status).send(err.body());
      req.log.error(err);
      return reply.code(409).send({ error: 'duplicate variant (same option values) or SKU' });
    }

    await db.update(schema.products).set({ updatedAt: new Date() }).where(eq(schema.products.id, product.id));
    return { ok: true };
  });

  // Delete a product — safe: keep order history (null variant refs), drop cart lines, then cascade.
  app.delete<{ Params: { id: string } }>('/v1/admin/products/:id', perm('product.delete'), async (req, reply) => {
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
    await auditAfter(req, {
      action: 'product.delete',
      entityType: 'product',
      entityId: product.id,
      changes: { before: { title: product.title, handle: product.handle, status: product.status } },
    });
    return reply.code(204).send();
  });

  // Vocabulary and suggestions for the product form: the store's catalogue profile ∪ values already in the catalogue.
  app.get('/v1/admin/product-options', perm('catalog.read'), async () => {
    const profile = catalogProfile;
    const merge = (base: string[], extra: (string | null)[]) =>
      Array.from(new Set([...base, ...extra.filter((x): x is string => !!x && x.trim().length > 0)])).sort(
        (a, b) => a.localeCompare(b),
      );
    const out = (axisValues: (string | null)[][], types: (string | null)[], cats: (string | null)[], vendors: (string | null)[], tags: string[]) => ({
      axes: profile.options.map((axis, i) => ({
        name: axis.name,
        swatch: !!axis.swatch,
        defaultValue: axis.defaultValue ?? '',
        // Curated order first (S, M, L...), then values only the catalogue knows, alphabetically.
        values: [
          ...axis.suggestions,
          ...merge([], axisValues[i] ?? []).filter((v) => !axis.suggestions.includes(v)),
        ],
      })),
      types: merge(profile.types, types),
      categories: merge(profile.categories, cats),
      vendors: merge([brand.name], vendors),
      tags: merge(profile.tags, tags),
      metafields: profile.metafields,
      defaults: profile.defaults,
    });
    if (!db) return out([], [], [], [], []);

    const vars = await db
      .select({ o1: schema.variants.option1, o2: schema.variants.option2, o3: schema.variants.option3 })
      .from(schema.variants);
    const prods = await db
      .select({ t: schema.products.productType, c: schema.products.category, v: schema.products.vendor, tags: schema.products.tags })
      .from(schema.products);
    return out(
      [vars.map((v) => v.o1), vars.map((v) => v.o2), vars.map((v) => v.o3)],
      prods.map((p) => p.t),
      prods.map((p) => p.c),
      prods.map((p) => p.v),
      prods.flatMap((p) => p.tags ?? []),
    );
  });

  // ---------------- Collections ----------------
  /** A collection's picture: a URL in the store's media storage (checked per route), or null to clear it. */
  const collectionImage = z
    .string()
    .trim()
    .max(1000)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v));

  // List with product counts (list order: position, then title).
  app.get('/v1/admin/collections', perm('catalog.read'), async () => {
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
      imagePath: c.imagePath,
      productCount: countByCol.get(c.id) ?? 0,
    }));
  });

  // Detail with its member products (in curated order).
  app.get<{ Params: { id: string } }>('/v1/admin/collections/:id', perm('catalog.read'), async (req, reply) => {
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

  app.post('/v1/admin/collections', perm('collection.create'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).max(120),
        description: z.string().nullable().optional(),
        seoTitle: seoOverride(70),
        seoDescription: seoOverride(200),
        isFeatured: z.boolean().optional(),
        /** Shown in the store. New collections are, unless this says otherwise. */
        published: z.boolean().optional(),
        imagePath: collectionImage,
        productIds: z.array(z.string().uuid()).optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    // A collection image must come from the store's own media storage (see lib/media-url.ts).
    const foreignImage = foreignMediaUrls(body.data.imagePath ? [body.data.imagePath] : []);
    if (foreignImage.length) return reply.code(400).send({ ...FOREIGN_MEDIA_ERROR, urls: foreignImage });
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
          imagePath: body.data.imagePath ?? null,
          publishedAt: body.data.published === false ? null : new Date(),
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

  app.patch<{ Params: { id: string } }>('/v1/admin/collections/:id', perm('collection.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z
      .object({
        title: z.string().min(1).max(120).optional(),
        description: z.string().nullable().optional(),
        seoTitle: seoOverride(70),
        seoDescription: seoOverride(200),
        isFeatured: z.boolean().optional(),
        /** Show in or hide from the store. Turning it back on keeps the first publish date. */
        published: z.boolean().optional(),
        imagePath: collectionImage,
        productIds: z.array(z.string().uuid()).optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    if (body.data.imagePath) {
      // New images must come from the store's media storage; the one already set stays allowed.
      const [current] = await db
        .select({ imagePath: schema.collections.imagePath })
        .from(schema.collections)
        .where(eq(schema.collections.id, req.params.id))
        .limit(1);
      const foreign = foreignMediaUrls([body.data.imagePath], current?.imagePath ? [current.imagePath] : []);
      if (foreign.length) return reply.code(400).send({ ...FOREIGN_MEDIA_ERROR, urls: foreign });
    }
    const { productIds, published, ...rest } = body.data;
    const fields = {
      ...rest,
      ...(published === undefined
        ? {}
        : { publishedAt: published ? sql`coalesce(${schema.collections.publishedAt}, now())` : null }),
    };
    if (Object.keys(fields).length) {
      await db.update(schema.collections).set(fields).where(eq(schema.collections.id, req.params.id));
    }
    if (productIds !== undefined) await replaceCollectionProducts(req.params.id, productIds);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/collections/:id', perm('collection.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [col] = await db
      .select({ id: schema.collections.id, title: schema.collections.title, handle: schema.collections.handle })
      .from(schema.collections)
      .where(eq(schema.collections.id, req.params.id))
      .limit(1);
    if (!col) return reply.code(404).send({ error: 'not found' });
    // collection_products rows cascade (FK onDelete cascade).
    await db.delete(schema.collections).where(eq(schema.collections.id, col.id));
    await auditAfter(req, {
      action: 'collection.delete',
      entityType: 'collection',
      entityId: col.id,
      changes: { before: { title: col.title, handle: col.handle } },
    });
    return reply.code(204).send();
  });

  // ---------------- Orders ----------------
  const ordersQuery = z.object({
    status: z.enum(schema.orderStatus.enumValues).optional(),
    payment: z.enum(schema.paymentStatus.enumValues).optional(),
  });

  app.get<{ Querystring: { status?: string; payment?: string } }>('/v1/admin/orders', perm('order.read'), async (req, reply) => {
    const query = ordersQuery.safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid', details: query.error.flatten() });
    if (!db) return [];
    const rows = await db
      .select()
      .from(schema.orders)
      .orderBy(desc(schema.orders.createdAt))
      .limit(200);
    const filtered = rows.filter(
      (o) =>
        (!query.data.status || o.status === query.data.status) &&
        (!query.data.payment || o.paymentStatus === query.data.payment),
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

  app.get<{ Params: { id: string } }>('/v1/admin/orders/:id', perm('order.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const order = await serializeOrder(req.params.id);
    if (!order) return reply.code(404).send({ error: 'not found' });
    // consent (Keva-owned, see CONSENT.md): the consent given at checkout, and whether the number sent STOP since.
    const consent = order.consentCode ? ((await consentsByCode([order.consentCode])).get(order.consentCode) ?? null) : null;
    const phoneStopped = order.phone ? await isPhoneOptedOut(order.phone) : false;
    // What the fulfilment routes would refuse with right now (null when the order may ship).
    return {
      ...order,
      consent,
      customerOptedOutOfWhatsapp: order.customerOptedOutOfWhatsapp || phoneStopped,
      fulfilmentHold: await fulfilmentHold(order.id),
      // Which carrier "Book shipment" uses, and which stored carrier names have an API behind them
      // (tracking refresh, label, cancel). Manual entries never do.
      shippingCarrier: { name: activeCarrier?.name ?? null, canBook: carrierCanBook },
      trackableCarriers: trackableCarrierNames,
    };
  });

  // Customers: registered accounts (profiles) with lifetime order stats. Staff accounts excluded.
  app.get('/v1/admin/customers', perm('customer.read'), async () => {
    if (!db) return [];
    // Three independent reads, issued together.
    const [rows, orderRows, staff] = await Promise.all([
      db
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
        .limit(500),
      // Location = most recent order's shipping address (blank until a customer orders).
      db
        .select({
          customerId: schema.orders.customerId,
          shippingAddress: schema.orders.shippingAddress,
        })
        .from(schema.orders)
        .where(isNotNull(schema.orders.customerId))
        .orderBy(desc(schema.orders.createdAt)),
      db.select({ userId: schema.staffMembers.userId }).from(schema.staffMembers),
    ]);
    const locationByCustomer = new Map<string, string>();
    for (const o of orderRows) {
      if (!o.customerId || locationByCustomer.has(o.customerId)) continue;
      const loc = formatLocation(o.shippingAddress);
      if (loc) locationByCustomer.set(o.customerId, loc);
    }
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
  app.get<{ Params: { id: string } }>('/v1/admin/customers/:id', perm('customer.read'), async (req, reply) => {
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
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/fulfillment', perm('order.ship'), async (req, reply) => {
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
    // Held while its own prescription is not approved (store-operations §4) or a late payment
    // left lines short of stock (§1).
    const hold = await fulfilmentHold(order.id);
    if (hold) return reply.code(409).send(hold);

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
  app.get<{ Params: { id: string } }>('/v1/admin/orders/:id/notifications', perm('order.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    return { notifications: await listOrderNotifications(req.params.id) };
  });

  // Deliberate re-send after a failure (bad number corrected, template fixed). Bypasses the
  // dedupe guard, so it's staff-only and always audited by the notification_log row it writes.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/notifications/resend', perm('order.notify'), async (req, reply) => {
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

  // Fulfil via the store's carrier (lib/carrier.ts): books a real shipment (AWB) instead of a
  // manually-typed tracking number. `/fulfillment/delhivery` is the old path, kept for admin
  // builds that predate the carrier switch.
  for (const path of ['/v1/admin/orders/:id/fulfillment/carrier', '/v1/admin/orders/:id/fulfillment/delhivery']) {
  app.post<{ Params: { id: string } }>(path, perm('order.ship'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const carrier = activeCarrier;
    if (!carrier || !carrierCanBook) {
      return reply.code(503).send({ error: 'carrier_not_configured' });
    }
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });
    // Held while its own prescription is not approved (store-operations §4) or a late payment
    // left lines short of stock (§1).
    const hold = await fulfilmentHold(order.id);
    if (hold) return reply.code(409).send(hold);

    // Booking is not idempotent at the carrier's end — a second call mints a second waybill and a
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
      // Above ₹50k carriers reject the consignment without an e-waybill; fail here with a clear
      // reason instead of letting their API return an opaque error.
      if (order.totalAmount > EWAYBILL_THRESHOLD_PAISE && !ewaybill) {
        bookingInFlight.delete(order.id);
        return reply.code(422).send({ error: 'ewaybill_required', threshold: EWAYBILL_THRESHOLD_PAISE });
      }

      const shipment = await carrier.createShipment({
        orderNumber: order.orderNumber,
        orderDate: order.createdAt,
        paymentMode: order.paymentMethod === 'cod' ? 'COD' : 'Prepaid',
        codAmount: Math.round(order.codAmount / 100),
        totalAmount: Math.round(order.totalAmount / 100),
        consignee: consigneeFrom(order, addr),
        productsDescription: describeItems(items),
        quantity: items.reduce((sum, i) => sum + i.quantity, 0),
        lines: shipmentLines(items),
        weightGrams: metrics.weightGrams,
        dimensions: metrics.dimensions,
        seller,
        hsnCode: metrics.hsnCode,
        ewaybillNumber: ewaybill,
      });
      if (metrics.estimatedVariantIds.length) {
        req.log.warn(
          { orderId: order.id, variantIds: metrics.estimatedVariantIds },
          'carrier booking used fallback weight/dimensions',
        );
      }

      await db.insert(schema.fulfillments).values({
        orderId: order.id,
        status: 'shipped',
        carrier: carrier.name,
        trackingNumber: shipment.waybill,
        trackingUrl: shipment.trackingUrl,
        carrierRef: shipment.carrierRef ?? null,
        shippedAt: new Date(),
      });
      await db
        .update(schema.orders)
        .set({ fulfillmentStatus: 'fulfilled', deliveryStatus: 'in_transit', updatedAt: new Date() })
        .where(eq(schema.orders.id, order.id));
      await db.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'fulfilled',
        message: `Shipped via ${carrier.name}${shipment.courierName ? ` (${shipment.courierName})` : ''} · ${shipment.waybill}${shipment.notice ? ` · ${shipment.notice}` : ''}`,
        actor: staffOf(req).userId,
      });
      notifyOrderEventDetached(order.id, 'order_shipped', req.log);
      mailDetached(() => sendOrderShipped(order.id, req.log), req.log);
      return {
        ok: true,
        carrier: carrier.name,
        courierName: shipment.courierName ?? null,
        notice: shipment.notice ?? null,
        waybill: shipment.waybill,
        trackingUrl: shipment.trackingUrl,
      };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'carrier_booking_failed', details: String(err) });
    } finally {
      bookingInFlight.delete(order.id);
    }
  });
  }

  // Cancel a booked waybill. Carriers only allow this before the parcel enters their network,
  // so a failure here is expected once it's been picked up — the order stays shipped.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/fulfillment/cancel', perm('order.unship'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });

    const [fulfillment] = await db
      .select()
      .from(schema.fulfillments)
      .where(eq(schema.fulfillments.orderId, order.id))
      .limit(1);
    const carrier = carrierByName(fulfillment?.carrier);
    if (!fulfillment?.trackingNumber || !carrier) {
      return reply.code(422).send({ error: 'no_carrier_shipment' });
    }
    if (order.deliveryStatus === 'delivered') {
      return reply.code(422).send({ error: 'already_delivered' });
    }

    try {
      await carrier.cancelShipment({ waybill: fulfillment.trackingNumber, carrierRef: fulfillment.carrierRef });
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'carrier_cancel_failed', details: String(err) });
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
        message: `${carrier.name} shipment cancelled · ${fulfillment.trackingNumber}`,
        actor: staffOf(req).userId,
      });
    });
    return { ok: true, waybill: fulfillment.trackingNumber };
  });

  // Packing slip / shipping label data for printing.
  app.get<{ Params: { id: string } }>('/v1/admin/orders/:id/label', perm('order.ship'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [fulfillment] = await db
      .select()
      .from(schema.fulfillments)
      .where(eq(schema.fulfillments.orderId, req.params.id))
      .limit(1);
    const carrier = carrierByName(fulfillment?.carrier);
    if (!fulfillment?.trackingNumber || !carrier) {
      return reply.code(422).send({ error: 'no_carrier_shipment' });
    }
    try {
      const label = await carrier.label({ waybill: fulfillment.trackingNumber, carrierRef: fulfillment.carrierRef });
      if (!label) return reply.code(404).send({ error: 'label_not_ready' });
      return { carrier: carrier.name, ...label };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'carrier_label_failed', details: String(err) });
    }
  });

  // Pull the live status for an order's shipment from its carrier on demand (the poller does this
  // on a schedule; this is the "refresh now" path from the order screen).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/tracking/sync', perm('order.ship'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    try {
      const result = await syncOrderTracking(req.params.id, { actor: staffOf(req).userId });
      if (result.outcome === 'not_found') return reply.code(404).send({ error: 'not found' });
      if (result.outcome === 'no_shipment') {
        return reply.code(422).send({ error: 'no_carrier_shipment' });
      }
      return { ok: true, ...result };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'carrier_tracking_failed', details: String(err) });
    }
  });

  // Mark delivered: for COD, collect cash (→ paid) and commit reserved stock (Backend §8.2).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/deliver', perm('order.deliver'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });
    // An order still short of stock after a late payment has not shipped what was paid for.
    const hold = await fulfilmentHold(order.id);
    if (hold?.error === 'stock_shortfall') return reply.code(409).send(hold);

    let outcome: 'delivered' | 'already' | 'cancelled' = 'delivered';
    try {
      outcome = await db.transaction(async (tx) => {
        // Locked and re-read, as cancel does: a double click, the tracking poller or a manual sync
        // may have delivered it already, and COD stock must be committed exactly once.
        const [current] = await tx.select().from(schema.orders).where(eq(schema.orders.id, order.id)).for('update');
        if (!current || current.status === 'cancelled') return 'cancelled' as const;
        if (current.deliveryStatus === 'delivered') return 'already' as const;
        const isCod = current.paymentMethod === 'cod';
        if (isCod && orderStockState(current.paymentStatus) === 'reserved') {
          const items = await tx
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.orderId, order.id))
            .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
          for (const it of items) {
            if (!it.variantId || heldUnits(it) <= 0) continue;
            await commitStock(tx, it.variantId, heldUnits(it), {
              referenceType: 'order',
              referenceId: order.id,
              orderItemId: it.id,
              actorUserId: staffOf(req).userId,
            });
          }
        }
        await tx
          .update(schema.orders)
          .set({
            deliveryStatus: 'delivered',
            status: 'completed',
            paymentStatus: isCod ? 'paid' : current.paymentStatus,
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
          message: isCod ? 'Delivered · cash collected' : 'Delivered',
          actor: staffOf(req).userId,
        });
        return 'delivered' as const;
      });
    } catch (err) {
      if (err instanceof InventoryError) return reply.code(err.status).send(err.body());
      throw err;
    }
    if (outcome === 'cancelled') return reply.code(409).send({ error: 'order_cancelled' });
    if (outcome === 'already') return { ok: true };
    notifyOrderEventDetached(order.id, 'order_delivered', req.log);
    mailDetached(() => sendOrderDelivered(order.id, req.log), req.log);
    return { ok: true };
  });

  // Cancel: restock and mark cancelled (refund handled separately for captured prepaid).
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/cancel', perm('order.cancel'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).limit(1);
    if (!order) return reply.code(404).send({ error: 'not found' });
    if (order.status === 'cancelled') return { ok: true };

    let cancelled = false;
    try {
      cancelled = await db.transaction(async (tx) => {
        // Re-read under the row lock: the reservation-expiry job or a payment may have moved it on.
        const [current] = await tx.select().from(schema.orders).where(eq(schema.orders.id, order.id)).for('update');
        if (!current || current.status === 'cancelled') return false;
        const items = await tx
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, order.id))
          .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
        // Unpaid (and undelivered COD) orders only hold a reservation: release it. Paid orders'
        // units already left on hand: restock them (into the lots they were sold from). Either way
        // only the units each line holds: a late payment may have left some short (heldUnits).
        const held = orderStockState(current.paymentStatus);
        for (const it of items) {
          const units = heldUnits(it);
          if (!it.variantId || held === 'none' || units <= 0) continue;
          const stockCtx = { referenceType: 'order', referenceId: order.id, orderItemId: it.id, actorUserId: staffOf(req).userId };
          if (held === 'reserved') await releaseStock(tx, it.variantId, units, stockCtx);
          else await restock(tx, it.variantId, units, stockCtx);
        }
        await tx
          .update(schema.orders)
          .set({
            status: 'cancelled',
            cancelledAt: new Date(),
            fulfillmentStatus: 'restocked',
            // An unpaid checkout is voided, so a payment arriving later is not taken as a sale.
            ...(current.paymentStatus === 'pending' ? { paymentStatus: 'voided' as const } : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.orders.id, order.id));
        await tx.insert(schema.orderEvents).values({
          orderId: order.id,
          type: 'cancelled',
          message: 'Order cancelled · inventory restocked',
          actor: staffOf(req).userId,
        });
        await auditInTx(tx, req, {
          action: 'order.cancel',
          entityType: 'order',
          entityId: order.id,
          changes: { before: { status: order.status, paymentStatus: order.paymentStatus }, after: { status: 'cancelled' } },
        });
        return true;
      });
    } catch (err) {
      if (err instanceof InventoryError) return reply.code(err.status).send(err.body());
      throw err;
    }
    if (!cancelled) return { ok: true };
    notifyOrderEventDetached(order.id, 'order_cancelled', req.log);
    mailDetached(() => sendOrderCancelled(order.id, req.log), req.log);
    return { ok: true };
  });

  /**
   * Resolve a late payment's stock shortfall after restocking (store-operations §1): each short
   * line reserves its missing units as far as stock allows (a paid prepaid order commits them
   * straight away). The order stays held while anything is still short. Part of getting an order
   * out of the door, so every role that ships may do it.
   */
  app.post<{ Params: { id: string } }>(
    '/v1/admin/orders/:id/stock-shortfall/reserve',
    perm('order.ship'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const actorUserId = staffOf(req).userId;
      try {
        const result = await db.transaction(async (tx) => {
          const [current] = await tx.select().from(schema.orders).where(eq(schema.orders.id, req.params.id)).for('update');
          if (!current) return { status: 404 as const, body: { error: 'not found' } };
          const held = orderStockState(current.paymentStatus);
          if (current.status === 'cancelled' || held === 'none') {
            return { status: 409 as const, body: { error: 'order_not_open', status: current.status } };
          }
          const { reserved, short } = await reserveShortfall(tx, current.id, { commit: held === 'committed', actorUserId });
          if (reserved > 0) {
            await tx.insert(schema.orderEvents).values({
              orderId: current.id,
              type: short ? 'stock_shortfall_reduced' : 'stock_shortfall_resolved',
              message: short
                ? `${reserved} unit${reserved === 1 ? '' : 's'} reserved again · ${short} still short`
                : `${reserved} unit${reserved === 1 ? '' : 's'} reserved again · nothing is short now`,
              actor: actorUserId,
              data: { reserved, short },
            });
          }
          await auditInTx(tx, req, {
            action: 'order.reserve_shortfall',
            entityType: 'order',
            entityId: current.id,
            changes: { reserved, short },
          });
          return { status: 200 as const, body: { ok: true, reserved, short } };
        });
        return reply.code(result.status).send(result.body);
      } catch (err) {
        if (err instanceof InventoryError) return reply.code(err.status).send(err.body());
        throw err;
      }
    },
  );

  // Refund (role-gated): record refund, hit Razorpay for captured prepaid, flip payment_status.
  app.post<{ Params: { id: string } }>('/v1/admin/orders/:id/refund', perm('order.refund'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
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
    await auditAfter(req, {
      action: 'order.refund',
      entityType: 'order',
      entityId: order.id,
      reason: body.data.reason ?? null,
      changes: { amount: body.data.amount, result },
    });
    return { ok: true, ...result };
  });

  // ---------------- Returns (reverse logistics) ----------------
  app.get<{ Querystring: { status?: string } }>('/v1/admin/returns', perm('return.read'), async (req) => {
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

  app.get<{ Params: { id: string } }>('/v1/admin/returns/:id', perm('return.read'), async (req, reply) => {
    const ret = await serializeReturn(req.params.id);
    if (!ret) return reply.code(404).send({ error: 'not found' });
    return ret;
  });

  /**
   * Approve a return. When a carrier and a return address are both configured this immediately
   * books the reverse pickup so the customer gets a waybill; otherwise the return sits at
   * 'approved' for manual collection rather than failing the whole action.
   */
  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/approve', perm('return.decide'), async (req, reply) => {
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

    const carrier = carrierCanBook ? activeCarrier : null;
    let carrierRef: string | null = null;
    if (carrier && (await reversePickupAvailable())) {
      try {
        const addr = (ret.pickupAddress ?? order.shippingAddress) as ShippingAddressJson;
        const [metrics, seller] = await Promise.all([measurePackage(lines), sellerBlock()]);
        const shipment = await carrier.createReversePickup({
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
        carrierRef = shipment.carrierRef ?? null;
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
          carrier: waybill && carrier ? carrier.name : null,
          waybill,
          trackingUrl,
          carrierRef,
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
      await auditInTx(tx, req, {
        action: 'return.approve',
        entityType: 'return',
        entityId: ret.id,
        changes: { orderId: order.id, waybill, bookingError },
      });
    });

    return { ok: true, waybill, trackingUrl, bookingError };
  });

  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/reject', perm('return.decide'), async (req, reply) => {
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
      await auditInTx(tx, req, {
        action: 'return.reject',
        entityType: 'return',
        entityId: ret.id,
        reason: body.data.note ?? null,
        changes: { orderId: ret.orderId, before: { status: ret.status } },
      });
    });
    return { ok: true };
  });

  /**
   * Goods are physically back. Sellable units go to stock; anything marked damaged is received
   * as unavailable stock ('return_damaged'), so inventory never counts it as available.
   */
  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/receive', perm('return.receive'), async (req, reply) => {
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
      .where(eq(schema.returnItems.returnId, ret.id))
      .orderBy(asc(schema.returnItems.variantId), asc(schema.returnItems.id));

    await db.transaction(async (tx) => {
      // Locked and re-checked, so a double-submitted receive cannot put the goods back twice.
      const [current] = await tx
        .select({ status: schema.returnRequests.status })
        .from(schema.returnRequests)
        .where(eq(schema.returnRequests.id, ret.id))
        .for('update');
      if (current?.status === 'received' || current?.status === 'refunded') return;
      for (const line of lines) {
        const isDamaged = damaged.has(line.id);
        if (line.variantId) {
          // Back into the lots the line was sold from; damaged units are kept as unavailable.
          const stockCtx = {
            referenceType: 'return',
            referenceId: ret.id,
            orderItemId: line.orderItemId,
            actorUserId: staffOf(req).userId,
          };
          if (isDamaged) await returnDamaged(tx, line.variantId, line.quantity, stockCtx);
          else await restock(tx, line.variantId, line.quantity, stockCtx);
        }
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
  app.post<{ Params: { id: string } }>('/v1/admin/returns/:id/refund', perm('return.refund'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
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
    await auditAfter(req, {
      action: 'order.refund',
      entityType: 'return',
      entityId: ret.id,
      reason: `Return · ${ret.reason}`,
      changes: { orderId: order.id, amount, requestedAmount: ret.refundAmount, result },
    });

    return { ok: true, ...result };
  });

  // ---------------- Discounts ----------------
  app.get('/v1/admin/discounts', perm('discount.read'), async () => {
    if (!db) return [];
    return db.select().from(schema.discounts).orderBy(desc(schema.discounts.createdAt));
  });

  app.post('/v1/admin/discounts', perm('discount.manage'), async (req, reply) => {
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
      await auditAfter(req, {
        action: 'discount.create',
        entityType: 'discount',
        entityId: row?.id ?? null,
        changes: { after: body.data },
      });
      return reply.code(201).send(row);
    } catch (err) {
      req.log.error(err);
      return reply.code(409).send({ error: 'could not create (code may already exist)' });
    }
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/discounts/:id', perm('discount.manage'), async (req, reply) => {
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
    const [before] = await db.select().from(schema.discounts).where(eq(schema.discounts.id, req.params.id)).limit(1);
    if (!before) return reply.code(404).send({ error: 'not found' });
    await db.update(schema.discounts).set(patch).where(eq(schema.discounts.id, req.params.id));
    invalidatePricingCache();
    await auditAfter(req, {
      action: 'discount.update',
      entityType: 'discount',
      entityId: before.id,
      changes: {
        before: Object.fromEntries(Object.keys(body.data).map((k) => [k, (before as Record<string, unknown>)[k]])),
        after: body.data,
      },
    });
    return { ok: true };
  });

  // ---------------- Staff (team) ----------------
  // List with joined profile info. View: owner/manager. Mutate: owner only (access control is
  // the single most sensitive action in the admin — kept tighter than everything else).
  app.get('/v1/admin/staff', perm('staff.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const rows = await db
      .select({
        userId: schema.staffMembers.userId,
        role: schema.staffMembers.role,
        isActive: schema.staffMembers.isActive,
        tabs: schema.staffMembers.tabs,
        createdAt: schema.staffMembers.createdAt,
        email: schema.profiles.email,
        fullName: schema.profiles.fullName,
      })
      .from(schema.staffMembers)
      .leftJoin(schema.profiles, eq(schema.profiles.id, schema.staffMembers.userId))
      .orderBy(desc(schema.staffMembers.createdAt));
    // Owners always have every tab, whatever is stored.
    return rows.map((r) => ({
      ...r,
      tabs: r.role === 'owner' ? null : cleanTabs(r.tabs),
      name: r.fullName?.trim() || r.email || 'Unknown',
    }));
  });

  /**
   * Invite a staff member: create their Supabase login, then grant admin access.
   *
   * An email that already has a login (typically a customer account) is refused with
   * 409 user_exists. Silently promoting it would hand admin access to whoever controls that
   * account, under credentials the owner never chose. The owner can re-send with
   * `promoteExisting: true` to grant access deliberately; the person then keeps their own
   * password (we never overwrite it) and must enrol MFA on their first admin sign-in.
   */
  app.post('/v1/admin/staff', perm('staff.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!supabaseAdmin) return reply.code(503).send({ error: 'auth not configured' });
    const body = z
      .object({
        email: z.string().trim().toLowerCase().email().max(254),
        password: STAFF_PASSWORD.optional(),
        role: z.enum(schema.staffRole.enumValues).default('staff'),
        tabs: tabsInput,
        promoteExisting: z.boolean().optional(),
      })
      .refine((b) => b.promoteExisting || !!b.password, { message: 'password required', path: ['password'] })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    const { email, role, promoteExisting } = body.data;
    const tabsCheck = checkTabsChange({ role, tabs: body.data.tabs });
    if (!tabsCheck.ok) return reply.code(400).send(tabsCheck);
    const tabs = tabsCheck.tabs ?? null;

    let userId: string | null = null;
    let promoted = false;
    if (!promoteExisting) {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: body.data.password!,
        email_confirm: true,
      });
      if (error) {
        if (error.code === 'email_exists' || error.code === 'user_already_exists') {
          return reply.code(409).send({ error: 'user_exists' });
        }
        req.log.error(error);
        return reply.code(409).send({ error: 'could_not_create_staff_user' });
      }
      userId = data.user?.id ?? null;
    } else {
      userId = await findAuthUserIdByEmail(email);
      if (!userId) return reply.code(404).send({ error: 'user_not_found' });
      promoted = true;
    }
    if (!userId) return reply.code(409).send({ error: 'could_not_create_staff_user' });

    const [existing] = await db
      .select()
      .from(schema.staffMembers)
      .where(eq(schema.staffMembers.userId, userId))
      .limit(1);
    // Changing an existing member's role belongs to PATCH /staff/:userId, which carries the
    // last-owner and self-demotion guards; the invite path must not become a way around them.
    if (existing) return reply.code(409).send({ error: 'already_staff', isActive: existing.isActive });

    const [row] = await db
      .insert(schema.staffMembers)
      .values({ userId, role, tabs, isActive: true })
      .returning();
    await auditAfter(req, {
      action: promoted ? 'staff.promote_existing' : 'staff.create',
      entityType: 'staff',
      entityId: userId,
      changes: { after: { email, role, tabs } },
    });
    return reply.code(201).send(row);
  });

  // Update a staff member's role / active flag / tabs — blocked from self-lockout and orphaning access.
  app.patch<{ Params: { userId: string } }>('/v1/admin/staff/:userId', perm('staff.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
    const body = z
      .object({
        role: z.enum(schema.staffRole.enumValues).optional(),
        isActive: z.boolean().optional(),
        tabs: tabsInput,
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const targetId = req.params.userId;
    if (targetId === staff.userId && body.data.role && body.data.role !== 'owner') {
      return reply.code(400).send({ error: 'cannot demote yourself' });
    }
    if (targetId === staff.userId && body.data.isActive === false) {
      return reply.code(400).send({ error: 'cannot deactivate yourself' });
    }
    const [current] = await db
      .select()
      .from(schema.staffMembers)
      .where(eq(schema.staffMembers.userId, targetId))
      .limit(1);
    if (!current) return reply.code(404).send({ error: 'not found' });
    const losesOwner = (body.data.role && body.data.role !== 'owner') || body.data.isActive === false;
    if (losesOwner && current.role === 'owner' && (await activeOwnerCount(targetId)) === 0) {
      return reply.code(400).send({ error: 'at least one active owner is required' });
    }
    const nextRole = body.data.role ?? current.role;
    const tabsCheck = checkTabsChange({
      role: nextRole,
      tabs: body.data.tabs,
      promoting: nextRole === 'owner' && current.role !== 'owner',
    });
    if (!tabsCheck.ok) return reply.code(400).send(tabsCheck);
    const set = {
      ...(body.data.role !== undefined && { role: body.data.role }),
      ...(body.data.isActive !== undefined && { isActive: body.data.isActive }),
      ...(tabsCheck.tabs !== undefined && { tabs: tabsCheck.tabs }),
    };
    if (!Object.keys(set).length) return { ok: true };
    await db.update(schema.staffMembers).set(set).where(eq(schema.staffMembers.userId, targetId));
    const tabsChanged =
      set.tabs !== undefined && JSON.stringify(set.tabs) !== JSON.stringify(cleanTabs(current.tabs));
    const action =
      body.data.isActive === false
        ? 'staff.deactivate'
        : body.data.role && body.data.role !== current.role
          ? 'staff.role_change'
          : tabsChanged
            ? 'staff.tabs_change'
            : 'staff.update';
    await auditAfter(req, {
      action,
      entityType: 'staff',
      entityId: targetId,
      changes: {
        before: { role: current.role, isActive: current.isActive, tabs: cleanTabs(current.tabs) },
        after: set,
      },
    });
    return { ok: true };
  });

  // Set a new password for a staff member who's locked out (they set their own from the account
  // menu normally — this is the owner-assisted path when that isn't possible).
  app.post<{ Params: { userId: string } }>('/v1/admin/staff/:userId/reset-password', perm('staff.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!supabaseAdmin) return reply.code(503).send({ error: 'auth not configured' });
    const body = z.object({ password: STAFF_PASSWORD }).safeParse(req.body);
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
    // The password itself is never recorded — only that it was reset, and by whom.
    await auditAfter(req, { action: 'staff.password_reset', entityType: 'staff', entityId: current.userId });
    return { ok: true };
  });

  // Revoke admin access — deletes the staff_members row only; the Supabase login is kept intact.
  app.delete<{ Params: { userId: string } }>('/v1/admin/staff/:userId', perm('staff.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const staff = staffOf(req);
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
    await auditAfter(req, {
      action: 'staff.remove',
      entityType: 'staff',
      entityId: current.userId,
      changes: { before: { role: current.role, isActive: current.isActive, tabs: cleanTabs(current.tabs) } },
    });
    return reply.code(204).send();
  });

  // ---------------- Settings ----------------
  // Store config: GST, COD limits, shipping. View: any staff. Mutate: managers may change the
  // returns policy; tax, COD, shipping rate and seller/pickup identity decide where money and
  // parcels go, so those keys additionally need settings.payment (owner).
  app.get('/v1/admin/settings', perm('settings.read'), async () => {
    if (!db) return DEFAULT_SETTINGS;
    // Daily reconciliation reports also live in `settings` (reconciliation:<date>); they are not
    // store config and grow by one row a day, so leave them out.
    const rows = await db
      .select()
      .from(schema.settings)
      .where(sql`${schema.settings.key} not like 'reconciliation:%'`);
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
      // Surfaces the carrier wiring in the UI so staff can see why auto-booking is unavailable.
      carrier: {
        name: activeCarrier?.name ?? null,
        configured: !!activeCarrier,
        canBook: carrierCanBook,
        pickupLocation: activeCarrier?.pickupLocation ?? null,
      },
    };
  });

  app.patch('/v1/admin/settings', perm('settings.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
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
            // Carriers reject the consignment rather than warning us.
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
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });

    const PAYMENT_KEYS = ['tax', 'cod', 'shipping', 'seller'] as const;
    if (PAYMENT_KEYS.some((k) => body.data[k] !== undefined)) {
      if (!(await requirePermission(req, reply, 'settings.payment'))) return reply;
    }

    const before: Record<string, unknown> = {};
    for (const key of ['tax', 'cod', 'seller', 'returns'] as const) {
      const patch = body.data[key];
      if (!patch) continue;
      const [existing] = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
      before[key] = existing?.value ?? null;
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
      before.shipping = rate ? { rateAmount: rate.rateAmount, freePrepaid: rate.freePrepaid } : null;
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
    await auditAfter(req, {
      action: 'settings.update',
      entityType: 'settings',
      entityId: Object.keys(before).join(','),
      changes: { before, after: body.data },
    });
    return { ok: true };
  });

  // ---------------- Content: pages ----------------
  const pageInput = z.object({
    slug: z
      .string()
      .min(1)
      .regex(/^[a-z0-9-]+$/, 'slug must be lowercase, digits and hyphens'),
    title: z.string().min(1).max(160),
    // Rich-text HTML from the editor. 200k characters is far beyond any real policy page or
    // article, and stops a runaway paste (or a hostile client) from storing megabytes per row.
    body: z.string().max(200_000).nullable().optional(),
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

  app.get('/v1/admin/pages', perm('content.read'), async () => {
    if (!db) return [];
    return db.select().from(schema.pages).orderBy(schema.pages.slug);
  });

  app.get<{ Params: { id: string } }>('/v1/admin/pages/:id', perm('content.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [page] = await db.select().from(schema.pages).where(eq(schema.pages.id, req.params.id)).limit(1);
    if (!page) return reply.code(404).send({ error: 'not found' });
    return page;
  });

  app.post('/v1/admin/pages', perm('content.publish'), async (req, reply) => {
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

  app.patch<{ Params: { id: string } }>('/v1/admin/pages/:id', perm('content.publish'), async (req, reply) => {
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

  app.delete<{ Params: { id: string } }>('/v1/admin/pages/:id', perm('content.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [page] = await db
      .delete(schema.pages)
      .where(eq(schema.pages.id, req.params.id))
      .returning({ id: schema.pages.id, slug: schema.pages.slug, title: schema.pages.title, type: schema.pages.type });
    if (page) {
      await auditAfter(req, {
        action: 'page.delete',
        entityType: 'page',
        entityId: page.id,
        changes: { before: { slug: page.slug, title: page.title, type: page.type } },
      });
    }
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

  app.get('/v1/admin/content-blocks', perm('content.read'), async () => {
    if (!db) return [];
    return db.select().from(schema.contentBlocks).orderBy(schema.contentBlocks.position);
  });

  app.post('/v1/admin/content-blocks', perm('content.publish'), async (req, reply) => {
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

  app.patch<{ Params: { id: string } }>('/v1/admin/content-blocks/:id', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = contentBlockInput.partial().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const patch: Record<string, unknown> = { ...body.data };
    if (body.data.data !== undefined) patch.data = body.data.data as object;
    await db.update(schema.contentBlocks).set(patch).where(eq(schema.contentBlocks.id, req.params.id));
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/content-blocks/:id', perm('content.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [block] = await db
      .delete(schema.contentBlocks)
      .where(eq(schema.contentBlocks.id, req.params.id))
      .returning({ id: schema.contentBlocks.id, key: schema.contentBlocks.key, type: schema.contentBlocks.type });
    if (block) {
      await auditAfter(req, {
        action: 'content_block.delete',
        entityType: 'content_block',
        entityId: block.id,
        changes: { before: { key: block.key, type: block.type } },
      });
    }
    return reply.code(204).send();
  });

  // ---------- reviews (moderation) ----------

  /**
   * Moderation queue. Defaults to 'pending' because that is the only status that needs
   * a decision — reviews from verified purchasers are auto-approved on submit and only
   * show up here when explicitly filtered for.
   */
  const reviewsQuery = z.object({
    status: z.string().max(20).optional(),
    productId: z.string().uuid().optional(),
  });

  app.get<{ Querystring: { status?: string; productId?: string } }>(
    '/v1/admin/reviews',
    perm('review.read'),
    async (req, reply) => {
      const query = reviewsQuery.safeParse(req.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid', details: query.error.flatten() });
      if (!db) return [];
      const valid = schema.reviewStatus.enumValues;
      const isValidStatus = (s: string): s is (typeof valid)[number] =>
        (valid as readonly string[]).includes(s);
      const filters = [];
      const status = query.data.status;
      if (status && status !== 'all' && isValidStatus(status)) {
        filters.push(eq(schema.productReviews.status, status));
      }
      if (query.data.productId) {
        filters.push(eq(schema.productReviews.productId, query.data.productId));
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
  app.get('/v1/admin/reviews/counts', perm('review.read'), async () => {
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

  app.patch<{ Params: { id: string } }>('/v1/admin/reviews/:id', perm('review.moderate'), async (req, reply) => {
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

    const [before] = await db
      .select({ status: schema.productReviews.status, staffReply: schema.productReviews.staffReply })
      .from(schema.productReviews)
      .where(eq(schema.productReviews.id, req.params.id))
      .limit(1);
    if (!before) return reply.code(404).send({ error: 'not found' });
    const [row] = await db
      .update(schema.productReviews)
      .set(patch)
      .where(eq(schema.productReviews.id, req.params.id))
      .returning();
    if (!row) return reply.code(404).send({ error: 'not found' });
    await auditAfter(req, {
      action: 'review.moderate',
      entityType: 'review',
      entityId: row.id,
      changes: { before, after: body.data },
    });
    return row;
  });

  app.delete<{ Params: { id: string } }>('/v1/admin/reviews/:id', perm('review.delete'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [review] = await db
      .delete(schema.productReviews)
      .where(eq(schema.productReviews.id, req.params.id))
      .returning({
        id: schema.productReviews.id,
        productId: schema.productReviews.productId,
        rating: schema.productReviews.rating,
        status: schema.productReviews.status,
      });
    if (review) {
      await auditAfter(req, {
        action: 'review.delete',
        entityType: 'review',
        entityId: review.id,
        changes: { before: { productId: review.productId, rating: review.rating, status: review.status } },
      });
    }
    return reply.code(204).send();
  });

  // ---------- audit trail ----------

  const auditQuery = z.object({
    limit: z.coerce.number().int().min(1).max(200).optional(),
    entity: z.string().max(40).optional(),
    entityId: z.string().uuid().optional(),
  });

  /** Newest-first staff audit rows (writes, refunds, access changes, denied attempts). */
  app.get<{ Querystring: { limit?: string; entity?: string; entityId?: string } }>(
    '/v1/admin/audit',
    perm('audit.read'),
    async (req, reply) => {
      const q = auditQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid', details: q.error.flatten() });
      if (!db) return [];
      const filters = [];
      if (q.data.entity) filters.push(eq(schema.auditLog.entity, q.data.entity));
      if (q.data.entityId) filters.push(eq(schema.auditLog.entityId, q.data.entityId));
      return db
        .select()
        .from(schema.auditLog)
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(schema.auditLog.createdAt))
        .limit(q.data.limit ?? 100);
    },
  );

  // ---------- notifications (admin activity feed) ----------

  const ACTIVITY_TYPES = [
    'order_placed',
    'order_cancelled',
    'return_requested',
    'review_submitted',
    'customer_signup',
    'newsletter_signup',
    'message_failed',
    'appointment_requested',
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
    perm('self.use'),
    async (req, reply) => {
      const q = feedQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });

      const requested = (q.data.types ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter((t): t is ActivityType => (ACTIVITY_TYPES as readonly string[]).includes(t));

      // Only the event types whose tab this member has. buildActivityFeed reads [] as "every
      // type", so an empty list is answered here.
      const staff = staffOf(req);
      const types = feedTypes(activityTypesFor(staff), requested);
      if (!types.length) return { items: [], unread: 0, seenAt: null };
      return buildActivityFeed(staff.userId, { limit: q.data.limit, types });
    },
  );

  const readBody = z.object({ keys: z.array(z.string().min(1).max(200)).max(500) });

  /** Mark specific items read — what clicking a single notification does. */
  app.post('/v1/admin/notifications/read', perm('self.use'), async (req, reply) => {
    const body = readBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    await markNotificationsRead(staffOf(req).userId, body.data.keys);
    return reply.code(204).send();
  });

  /** Mark everything read by moving this staff member's watermark to now. */
  app.post('/v1/admin/notifications/read-all', perm('self.use'), async (req) => {
    const seenAt = await markAllNotificationsRead(staffOf(req).userId);
    return { seenAt };
  });
}
