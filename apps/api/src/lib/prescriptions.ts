/**
 * Prescription gate (COM-09, docs/store-operations.md §4). Off unless the store turns it on.
 *
 * Prescriptions are health data. Nothing in this module logs, and nothing about a prescription
 * (its status, file name or path) may go into analytics, logs, push or message bodies. Files
 * live in the private `prescriptions` bucket and are only ever read through signed URLs.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { eq, or } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { DbTx } from './inventory';

export const PRESCRIPTION_SETTINGS_KEY = 'prescriptions';
export const PRESCRIPTION_BUCKET = 'prescriptions';
/** Mirrors the bucket's own limit in packages/db/sql/02_storage.sql. */
export const PRESCRIPTION_MAX_BYTES = 10 * 1024 * 1024;
/** Staff file links live this long (seconds). */
export const PRESCRIPTION_VIEW_SECONDS = 60;

/** Accepted file types and the extension the server gives each. */
export const PRESCRIPTION_TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type PrescriptionMimeType = keyof typeof PRESCRIPTION_TYPES;
export const PRESCRIPTION_MIME_TYPES = Object.keys(PRESCRIPTION_TYPES) as [PrescriptionMimeType, ...PrescriptionMimeType[]];

export const prescriptionSettingsSchema = z.object({
  mode: z.enum(['off', 'upload', 'approved']),
  validityDays: z.number().int().min(1).max(730),
});
export type PrescriptionSettings = z.infer<typeof prescriptionSettingsSchema>;
export type PrescriptionMode = PrescriptionSettings['mode'];

export const DEFAULT_PRESCRIPTION_SETTINGS: PrescriptionSettings = { mode: 'off', validityDays: 180 };

/** Stored settings merged over the defaults; anything malformed falls back to the default (off). */
export function parsePrescriptionSettings(value: unknown): PrescriptionSettings {
  const merged = { ...DEFAULT_PRESCRIPTION_SETTINGS, ...(value && typeof value === 'object' ? value : {}) };
  const parsed = prescriptionSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_SETTINGS;
}

export async function loadPrescriptionSettings(): Promise<PrescriptionSettings> {
  if (!db) return DEFAULT_PRESCRIPTION_SETTINGS;
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, PRESCRIPTION_SETTINGS_KEY))
    .limit(1);
  return parsePrescriptionSettings(row?.value);
}

/** Today's calendar date in the store time zone (IST, UTC+05:30), as YYYY-MM-DD. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** A YYYY-MM-DD date plus `days` calendar days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Server-chosen storage path for a new upload: `<userId>/<uuid>.<ext>`. */
export function newPrescriptionPath(userId: string, mimeType: PrescriptionMimeType): string {
  return `${userId}/${randomUUID()}.${PRESCRIPTION_TYPES[mimeType]}`;
}

const PATH_RE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$/;

/**
 * The file type a registered path must hold, or null when the path is not one this server could
 * have issued to `userId` (another customer's folder, a traversal, an unknown extension).
 */
export function mimeTypeForOwnPath(userId: string, path: string): PrescriptionMimeType | null {
  const m = PATH_RE.exec(path);
  if (!m || m[1] !== userId.toLowerCase()) return null;
  const ext = m[2];
  const hit = (Object.entries(PRESCRIPTION_TYPES) as [PrescriptionMimeType, string][]).find(([, e]) => e === ext);
  return hit ? hit[0] : null;
}

type OrderState = { status: string; paymentStatus: string; cartId: string | null };

/**
 * Whether the order a prescription is attached to still counts. A cancelled or voided order lets
 * the prescription go; so does the unpaid attempt on the cart now checking out, because checkout
 * voids that attempt before it creates the new order.
 */
export function orderHoldsPrescription(order: OrderState | null | undefined, checkoutCartId?: string): boolean {
  if (!order) return false;
  if (order.status === 'cancelled') return false;
  if (order.paymentStatus === 'voided' || order.paymentStatus === 'failed') return false;
  if (checkoutCartId && order.cartId === checkoutCartId && order.paymentStatus === 'pending') return false;
  return true;
}

export type PrescriptionRejection = 'not_found' | 'rejected' | 'expired' | 'not_approved' | 'in_use';

/**
 * May this prescription be used for a new order? One rule for the checkout pre-check and the
 * locked re-check inside the order transaction.
 *
 * - It must be the buyer's own (anything else reads as not found).
 * - Rejected never; approved only up to and including its valid-until date.
 * - Pending only in 'upload' mode, and only while no live order holds it: a pending prescription
 *   is what holds that order from fulfilment, so it cannot be moved to another one.
 */
export function prescriptionUsable(
  p: { userId: string; status: 'pending' | 'approved' | 'rejected'; validUntil: string | null } | null | undefined,
  ctx: { userId: string; mode: PrescriptionMode; today: string; heldByLiveOrder: boolean },
): { ok: true } | { ok: false; reason: PrescriptionRejection } {
  if (!p || p.userId !== ctx.userId) return { ok: false, reason: 'not_found' };
  if (p.status === 'rejected') return { ok: false, reason: 'rejected' };
  if (p.status === 'approved') {
    if (p.validUntil && p.validUntil < ctx.today) return { ok: false, reason: 'expired' };
    return { ok: true };
  }
  if (ctx.mode !== 'upload') return { ok: false, reason: 'not_approved' };
  if (ctx.heldByLiveOrder) return { ok: false, reason: 'in_use' };
  return { ok: true };
}

type Reader = Pick<DbTx, 'select'>;

/**
 * Checkout's view of a prescription: is it usable for an order on `cartId` right now? Run once
 * before the order transaction (to refuse early, before stock is reserved or an order number is
 * used) and again inside it with `lock`, which holds the row until commit so two checkouts cannot
 * both take the same pending prescription.
 *
 * "Held by a live order" looks at every order that took it (orders.prescription_id), not only the
 * one prescriptions.order_id points at: a voided checkout revived by a late payment holds its
 * prescription again even after another order was placed with it.
 */
export async function checkPrescriptionForCheckout(
  reader: Reader,
  opts: { prescriptionId: string; userId: string; mode: PrescriptionMode; cartId: string; lock?: boolean },
): Promise<ReturnType<typeof prescriptionUsable>> {
  const query = reader
    .select({
      userId: schema.prescriptions.userId,
      status: schema.prescriptions.status,
      validUntil: schema.prescriptions.validUntil,
      orderId: schema.prescriptions.orderId,
    })
    .from(schema.prescriptions)
    .where(eq(schema.prescriptions.id, opts.prescriptionId))
    .limit(1);
  const [row] = opts.lock ? await query.for('update') : await query;
  const holders: OrderState[] = row
    ? await reader
        .select({ status: schema.orders.status, paymentStatus: schema.orders.paymentStatus, cartId: schema.orders.cartId })
        .from(schema.orders)
        .where(
          row.orderId
            ? or(eq(schema.orders.prescriptionId, opts.prescriptionId), eq(schema.orders.id, row.orderId))
            : eq(schema.orders.prescriptionId, opts.prescriptionId),
        )
    : [];
  return prescriptionUsable(row, {
    userId: opts.userId,
    mode: opts.mode,
    today: istToday(),
    heldByLiveOrder: holders.some((o) => orderHoldsPrescription(o, opts.cartId)),
  });
}

export type PrescriptionHold = 'prescription_pending' | 'prescription_rejected';

/** The hold a prescription's status puts on its order: none once approved. */
export function prescriptionHoldOf(status: 'pending' | 'approved' | 'rejected' | null | undefined): PrescriptionHold | null {
  if (status === 'rejected') return 'prescription_rejected';
  if (status === 'pending') return 'prescription_pending';
  return null;
}

/**
 * Why an order may not be fulfilled yet for its prescription, or null when it may. An order is
 * held while the prescription checkout accepted for it (orders.prescription_id) is not approved,
 * whatever the store's mode is now: an order taken on an unreviewed prescription stays held until
 * staff approve it or cancel the order. It follows the order's own column, not
 * prescriptions.order_id, which moves on to the latest order when an approved one is reused.
 */
export async function prescriptionHold(orderId: string, reader: Reader | null = db): Promise<PrescriptionHold | null> {
  if (!reader) return null;
  const [row] = await reader
    .select({ status: schema.prescriptions.status })
    .from(schema.orders)
    .innerJoin(schema.prescriptions, eq(schema.prescriptions.id, schema.orders.prescriptionId))
    .where(eq(schema.orders.id, orderId))
    .limit(1);
  return prescriptionHoldOf(row?.status);
}

type PrescriptionRow = typeof schema.prescriptions.$inferSelect;

/** What a customer sees of their own prescription. Never the storage path. */
export function toCustomerPrescription(p: PrescriptionRow) {
  return {
    id: p.id,
    status: p.status,
    mimeType: p.mimeType,
    sizeBytes: p.sizeBytes,
    createdAt: p.createdAt,
    reviewedAt: p.reviewedAt,
    validUntil: p.validUntil,
    rejectionReason: p.rejectionReason,
    orderId: p.orderId,
  };
}
