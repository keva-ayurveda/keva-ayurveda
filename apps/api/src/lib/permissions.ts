import type { staffRole } from '@store/db';
import { ADMIN_TABS, isAdminTabId, type AdminTabId } from '@store/core';

/**
 * Staff permissions — the single answer to "may this role do this admin action?".
 *
 * Every /v1/admin route declares exactly one permission in its route config
 * (`{ config: { permission: 'order.cancel' } }`); the admin plugin refuses to start if a route
 * forgets (see adminRoutes' onRoute hook) and checks the caller's role before the handler runs.
 * A handler may ask for a further permission when one route covers actions of different weight
 * (settings: return policy vs payment/delivery config).
 *
 * Least privilege, by role (the `staff_role` enum in packages/db/src/schema.ts):
 *   owner   — everything.
 *   manager — runs the store day to day and handles money (refunds, cancellations, discounts,
 *             catalogue and content, deletes), but cannot change who has access, the
 *             payment/delivery configuration (COD, tax, shipping rate, seller/pickup identity)
 *             or compliance settings (a product's GST rate, lifting a product's prescription
 *             requirement, the store's prescription checks).
 *   staff   — reads, plus fulfilment: ship, book/refresh the carrier, mark delivered, receive
 *             returned goods, re-send customer messages. No refunds, cancellations, discounts,
 *             deletes, catalogue edits, settings or staff management.
 *
 * Industry-neutral on purpose: the permission names describe commerce operations, not a store.
 */

export type StaffRole = (typeof staffRole.enumValues)[number];

/** Every role, lowest privilege last — mirrors the schema enum (the test asserts they match). */
export const STAFF_ROLES = ['owner', 'manager', 'staff'] as const satisfies readonly StaffRole[];

const ALL: readonly StaffRole[] = STAFF_ROLES;
const MANAGERS: readonly StaffRole[] = ['owner', 'manager'];
const OWNER: readonly StaffRole[] = ['owner'];

export const PERMISSIONS = {
  // Own session: identity, ⌘K search, the activity feed and its read marks.
  'self.use': ALL,

  'catalog.read': ALL,
  /**
   * Create and edit products. Setting or changing a product's GST rate, or turning its
   * prescription requirement off, also needs 'settings.payment' (checked in the handler); turning
   * it on does not.
   */
  'product.create': MANAGERS,
  'product.update': MANAGERS,
  'product.delete': MANAGERS,
  'collection.manage': MANAGERS,
  /** Create a collection: the Collections page, and the product editor's "new collection". */
  'collection.create': MANAGERS,
  'collection.delete': MANAGERS,

  'customer.read': ALL,

  'order.read': ALL,
  /**
   * Manual tracking, carrier booking, tracking refresh, packing slip, and reserving again the
   * units a late payment was short of (so the order can ship).
   */
  'order.ship': ALL,
  /** Mark delivered (for COD this also records the cash as collected). */
  'order.deliver': ALL,
  /** Re-send a customer message that failed. Writes its own notification_log row. */
  'order.notify': ALL,
  /** Void a booked waybill and put the order back to unfulfilled. */
  'order.unship': MANAGERS,
  'order.cancel': MANAGERS,
  /** Order refunds and return settlements — anything that moves money back to a customer. */
  'order.refund': MANAGERS,

  'return.read': ALL,
  /** Approve or reject a return request. */
  'return.decide': MANAGERS,
  /** Settle a return with a refund (POST /returns/:id/refund). Money, so managers. */
  'return.refund': MANAGERS,
  /** Goods physically back — restock the sellable units. */
  'return.receive': ALL,

  'discount.read': ALL,
  'discount.manage': MANAGERS,

  'content.read': ALL,
  'content.publish': MANAGERS,
  'content.delete': MANAGERS,

  'review.read': ALL,
  'review.moderate': MANAGERS,
  'review.delete': MANAGERS,

  'settings.read': ALL,
  /** Store policy that carries no payment or delivery risk (the returns window). */
  'settings.manage': MANAGERS,
  /**
   * Tax, COD limits, shipping rate and seller/pickup identity — where money and parcels go. Also
   * the compliance switches: a product's GST rate, turning a product's prescription requirement
   * off, and the store's prescription checks (PUT /v1/admin/prescriptions/settings).
   */
  'settings.payment': OWNER,

  'staff.read': MANAGERS,
  'staff.manage': OWNER,

  'audit.read': MANAGERS,

  /** Stock levels, batches, expiry, movement history, locations. */
  'inventory.read': ALL,
  /** Goods in from a supplier (with batch and expiry) — warehouse work, so every role. */
  'inventory.receive': ALL,
  /** Move stock between locations. Units are conserved, so every role. */
  'inventory.transfer': ALL,
  /** Corrections that change what the business owns: adjust, count, damage, write-off, expire. */
  'inventory.adjust': MANAGERS,
  /** Create, edit and deactivate stock locations. */
  'location.manage': MANAGERS,
  /** Which orders a batch went into (the recall dialog). Every role, like the rest of inventory. */
  'inventory.recall': ALL,
  /** The inventory settings key (expiry warning, FEFO). */
  'inventory.settings': MANAGERS,

  /** Sales, conversion and stock-value dashboard. Revenue is sensitive business data. */
  'report.read': MANAGERS,

  /**
   * Prescriptions are health data. Viewing a file and deciding on it are both limited to
   * managers until a pharmacist role exists, and every view is audited.
   */
  'prescription.read': MANAGERS,
  'prescription.review': MANAGERS,

  /**
   * Bookings, enquiries and call-back requests (WhatsApp menu and website form). Every role sees
   * them so whoever is on the desk can call the customer back; confirming, rescheduling and
   * closing one (which can message the customer) is for owners and managers.
   */
  'appointment.read': ALL,
  'appointment.manage': MANAGERS,

  /**
   * Blog (Keva client module, routes/blog.ts): its own permissions so it can be given on its own
   * (tab blog) without Content. Managers with the Blog tab run the whole blog: create, edit,
   * publish and delete any post, category or tag.
   */
  'blog.read': ALL,
  'blog.publish': MANAGERS,
  'blog.delete': MANAGERS,

  // yoga (client module, see YOGA.md)
  'yoga.read': ALL,
  'yoga.manage': MANAGERS,
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PERMISSIONS, value);
}

/** Role alone (deny-by-default: an unknown role, or one missing from the map, can do nothing). */
export function roleCan(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

/**
 * Which admin tabs each permission belongs to (docs/staff-access.md). A member restricted to some
 * tabs may use a permission only when it belongs to one of them. A permission shared by several
 * screens lists every tab whose screen really calls a route that declares it; `self.use` is the
 * only tab-free one (own session, search, feed, flags).
 */
export const PERMISSION_TABS: Record<Permission, readonly AdminTabId[]> = {
  'self.use': [],
  'catalog.read': ['products', 'collections'],
  'product.create': ['products'],
  'product.update': ['products'],
  'product.delete': ['products'],
  'collection.manage': ['collections'],
  // The product editor can create a collection on the spot.
  'collection.create': ['collections', 'products'],
  'collection.delete': ['collections'],
  'customer.read': ['customers'],
  'order.read': ['orders'],
  'order.ship': ['orders'],
  'order.deliver': ['orders'],
  'order.notify': ['orders'],
  'order.unship': ['orders'],
  'order.cancel': ['orders'],
  'order.refund': ['orders'],
  'return.read': ['returns'],
  'return.decide': ['returns'],
  'return.refund': ['returns'],
  'return.receive': ['returns'],
  'discount.read': ['discounts'],
  'discount.manage': ['discounts'],
  'content.read': ['content'],
  'content.publish': ['content'],
  'content.delete': ['content'],
  'review.read': ['reviews'],
  'review.moderate': ['reviews'],
  'review.delete': ['reviews'],
  // Inventory, prescriptions and the product editor read their own settings keys.
  'settings.read': ['settings', 'inventory', 'prescriptions', 'products'],
  'settings.manage': ['settings'],
  // A product's GST rate / prescription switch, and the store's prescription checks.
  'settings.payment': ['settings', 'products', 'prescriptions'],
  'staff.read': ['staff'],
  'staff.manage': ['staff'],
  'audit.read': ['staff'],
  'inventory.read': ['inventory'],
  'inventory.receive': ['inventory'],
  'inventory.transfer': ['inventory'],
  'inventory.adjust': ['inventory'],
  'location.manage': ['inventory'],
  'inventory.recall': ['inventory'],
  'inventory.settings': ['inventory'],
  'report.read': ['dashboard'],
  'prescription.read': ['prescriptions'],
  'prescription.review': ['prescriptions'],
  'appointment.read': ['appointments'],
  'appointment.manage': ['appointments'],
  // ---- client module ----
  'blog.read': ['blog'],
  'blog.publish': ['blog'],
  'blog.delete': ['blog'],
  // yoga (client module, see YOGA.md)
  'yoga.read': ['yoga'],
  'yoga.manage': ['yoga'],
};

/**
 * The permission a tab's own page needs. A tab is shown to a member only when they hold it, so
 * Settings stays an owner/manager entry (staff may read settings, but not edit any).
 */
export const TAB_PAGE_PERMISSION: Record<AdminTabId, Permission> = {
  dashboard: 'report.read',
  products: 'catalog.read',
  collections: 'catalog.read',
  inventory: 'inventory.read',
  orders: 'order.read',
  returns: 'return.read',
  appointments: 'appointment.read',
  prescriptions: 'prescription.read',
  customers: 'customer.read',
  reviews: 'review.read',
  discounts: 'discount.read',
  content: 'content.read',
  staff: 'staff.read',
  settings: 'settings.manage',
  // ---- client module ----
  blog: 'blog.read',
  yoga: 'yoga.read',
};

/** What decides access: the member's role and their tab list (null = every tab). */
export interface StaffAccess {
  role: string | null | undefined;
  tabs: readonly string[] | null | undefined;
}

/** Role allows it **and** (owner, or no tab restriction, or tab-free, or one of their tabs). */
export function can(staff: StaffAccess, permission: Permission): boolean {
  if (!roleCan(staff.role, permission)) return false;
  if (staff.role === 'owner' || staff.tabs == null) return true;
  const needs = PERMISSION_TABS[permission];
  return needs.length === 0 || needs.some((t) => staff.tabs!.includes(t));
}

/** The tabs this member sees, in sidebar order (what /v1/admin/me returns). */
export function effectiveTabs(staff: StaffAccess): AdminTabId[] {
  return ADMIN_TABS.map((t) => t.id).filter((id) => can(staff, TAB_PAGE_PERMISSION[id]));
}

/** Read side: unknown ids (a tab a later version removed) are ignored, never an error. */
export function cleanTabs(raw: readonly string[] | null | undefined): AdminTabId[] | null {
  if (raw == null) return null;
  return raw.filter(isAdminTabId);
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Required on every /v1/admin route — see lib/permissions.ts. */
    permission?: Permission;
  }
}
