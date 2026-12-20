import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm, staffOf } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import {
  InventoryError,
  adjustStock,
  countStock,
  damageStock,
  getInventorySettings,
  lotUnavailableUnits,
  receiveStock,
  setBatchTracking,
  transferStock,
  updateBatchDetails,
  writeOffStock,
  type DbTx,
  type MovementContext,
} from '../lib/inventory';
import {
  IMPORT_MAX_ROWS,
  INVENTORY_SETTING_BOUNDS,
  addDays,
  batchState,
  decodeCursor,
  duplicateCountRows,
  effectiveThreshold,
  encodeCursor,
  importRowError,
  isIsoDate,
  parseInventorySettings,
  pageLimit,
  splitLevelAcrossLots,
  stockFlags,
  storeDate,
  storeDayStart,
  toCsv,
  variantTitleOf,
  withReceiveLine,
  type ImportErrorCode,
  type InventorySettings,
  type MovementKind,
} from '../lib/inventory-rules';

/**
 * Inventory admin API (docs/store-operations.md §2): stock list and detail, the movement ledger,
 * goods in, adjustments, transfers, batches and recalls, CSV export/import, inventory settings
 * and locations. Registered inside adminRoutes, so every route passes perm(), and `:id` /
 * `:variantId` params are uuid-checked before the handler runs.
 *
 * Every stock change goes through lib/inventory.ts inside one transaction with exactly one
 * audit_log row; the stock rules' refusals (InventoryError) come back as `{ error: code, ... }`
 * with 400, 404 or 409.
 */

const V = schema.variants;
const P = schema.products;
const L = schema.inventoryLevels;
const B = schema.inventoryBatches;
const M = schema.inventoryMovements;
const LOC = schema.locations;

/** Free-text search input cap (contract conventions). */
const SEARCH_MAX = 100;

const uuid = z.string().uuid();
const isoDate = z.string().refine((s) => isIsoDate(s), 'expected a YYYY-MM-DD date');
const text = (max: number) => z.string().trim().max(max);
const batchNumber = z.string().trim().min(1).max(64);

const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function invalid(reply: FastifyReply, error: z.ZodError) {
  return reply.code(400).send({ error: 'invalid', details: error.flatten() });
}

function noDb(reply: FastifyReply) {
  return reply.code(503).send({ error: 'database not configured' });
}

/** Run a handler body, answering a stock rule's refusal with its status and code. */
async function guarded(reply: FastifyReply, run: () => Promise<unknown>): Promise<unknown> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof InventoryError) return reply.code(err.status).send(err.body());
    throw err;
  }
}

// ---------- serializers ----------

type LevelFigures = { onHand: number; available: number; committed: number; unavailable: number };
type LevelOut = LevelFigures & { locationId: string; locationName: string };

const figures = (l: LevelFigures): LevelFigures => ({
  onHand: l.onHand,
  available: l.available,
  committed: l.committed,
  unavailable: l.unavailable,
});

async function levelOut(ex: Pick<DbTx, 'select'>, l: LevelFigures & { locationId: string }): Promise<LevelOut> {
  const [loc] = await ex.select({ name: LOC.name }).from(LOC).where(eq(LOC.id, l.locationId)).limit(1);
  return { locationId: l.locationId, locationName: loc?.name ?? '', ...figures(l) };
}

const iso = (d: Date | string | null | undefined): string | null =>
  d == null ? null : d instanceof Date ? d.toISOString() : new Date(d).toISOString();

type LotRow = typeof B.$inferSelect;

function batchOut(lot: LotRow, locationName: string, today: string, warningDays: number) {
  const { state, daysToExpiry } = batchState(lot, today, warningDays);
  return {
    id: lot.id,
    locationId: lot.locationId,
    locationName,
    batchNumber: lot.batchNumber,
    mfgDate: lot.mfgDate,
    expiryDate: lot.expiryDate,
    quantity: lot.quantity,
    unitCostAmount: lot.unitCostAmount,
    supplier: lot.supplier,
    notes: lot.notes,
    receivedAt: iso(lot.receivedAt)!,
    expiredAt: iso(lot.expiredAt),
    daysToExpiry,
    state,
  };
}

/** Product variant count, for "null variant title on a single-variant product". */
const variantCountSql = sql<number>`(select count(*)::int from ${V} v2 where v2.product_id = ${V.productId})`;

/** The ledger select: movement + location, lot, actor and variant names. */
function movementSelect() {
  return db!
    .select({
      id: M.id,
      kind: M.kind,
      quantity: M.quantity,
      deltaOnHand: M.deltaOnHand,
      deltaAvailable: M.deltaAvailable,
      deltaCommitted: M.deltaCommitted,
      deltaUnavailable: M.deltaUnavailable,
      locationId: M.locationId,
      locationName: LOC.name,
      batchId: M.batchId,
      batchNumber: B.batchNumber,
      reason: M.reason,
      referenceType: M.referenceType,
      referenceId: M.referenceId,
      actorUserId: M.actorUserId,
      actorName: sql<string | null>`coalesce(${schema.profiles.fullName}, ${schema.profiles.email})`,
      note: M.note,
      createdAt: M.createdAt,
      cursorTs: sql<string>`to_char(${M.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      variantId: M.variantId,
      productTitle: P.title,
      option1: V.option1,
      option2: V.option2,
      option3: V.option3,
      sku: V.sku,
      variantCount: variantCountSql,
    })
    .from(M)
    .innerJoin(V, eq(V.id, M.variantId))
    .innerJoin(P, eq(P.id, V.productId))
    .leftJoin(LOC, eq(LOC.id, M.locationId))
    .leftJoin(B, eq(B.id, M.batchId))
    .leftJoin(schema.profiles, eq(schema.profiles.id, M.actorUserId));
}

type MovementRow = Awaited<ReturnType<ReturnType<typeof movementSelect>['execute']>>[number];

function movementOut(r: MovementRow, withVariant: boolean) {
  const base = {
    id: r.id,
    kind: r.kind as MovementKind,
    quantity: r.quantity,
    deltaOnHand: r.deltaOnHand,
    deltaAvailable: r.deltaAvailable,
    deltaCommitted: r.deltaCommitted,
    deltaUnavailable: r.deltaUnavailable,
    locationId: r.locationId,
    locationName: r.locationName ?? null,
    batchId: r.batchId,
    batchNumber: r.batchNumber ?? null,
    reason: r.reason,
    referenceType: r.referenceType,
    referenceId: r.referenceId,
    actorUserId: r.actorUserId,
    actorName: r.actorName ?? null,
    note: r.note,
    createdAt: iso(r.createdAt)!,
  };
  if (!withVariant) return base;
  return {
    ...base,
    variantId: r.variantId,
    productTitle: r.productTitle,
    variantTitle: variantTitleOf([r.option1, r.option2, r.option3], Number(r.variantCount)),
    sku: r.sku,
  };
}

/** GET /v1/admin/inventory/:variantId — also returned after PATCH. */
async function inventoryDetail(variantId: string) {
  const d = db!;
  const [v] = await d
    .select({
      variantId: V.id,
      productId: V.productId,
      productTitle: P.title,
      option1: V.option1,
      option2: V.option2,
      option3: V.option3,
      sku: V.sku,
      hsnCode: V.hsnCode,
      priceAmount: V.priceAmount,
      costAmount: V.costAmount,
      trackBatches: V.trackBatches,
      lowStockThreshold: V.lowStockThreshold,
      variantCount: variantCountSql,
    })
    .from(V)
    .innerJoin(P, eq(P.id, V.productId))
    .where(eq(V.id, variantId))
    .limit(1);
  if (!v) return null;
  const settings = await getInventorySettings(d);
  const today = storeDate();

  const levelRows = await d
    .select({
      locationId: L.locationId,
      locationName: LOC.name,
      onHand: L.onHand,
      available: L.available,
      committed: L.committed,
      unavailable: L.unavailable,
    })
    .from(L)
    .innerJoin(LOC, eq(LOC.id, L.locationId))
    .where(eq(L.variantId, variantId))
    .orderBy(desc(LOC.isDefault), asc(LOC.name));
  const totals = levelRows.reduce<LevelFigures>(
    (s, l) => ({
      onHand: s.onHand + l.onHand,
      available: s.available + l.available,
      committed: s.committed + l.committed,
      unavailable: s.unavailable + l.unavailable,
    }),
    { onHand: 0, available: 0, committed: 0, unavailable: 0 },
  );

  const lotSelect = () =>
    d.select({ lot: B, locationName: LOC.name }).from(B).innerJoin(LOC, eq(LOC.id, B.locationId));
  const stocked = await lotSelect()
    .where(and(eq(B.variantId, variantId), gt(B.quantity, 0)))
    .orderBy(sql`${B.expiryDate} asc nulls last`, asc(B.receivedAt), asc(B.id));
  const emptied = await lotSelect()
    .where(and(eq(B.variantId, variantId), lte(B.quantity, 0)))
    .orderBy(desc(B.receivedAt), desc(B.id))
    .limit(20);

  const movements = await movementSelect()
    .where(eq(M.variantId, variantId))
    .orderBy(desc(M.createdAt), desc(M.id))
    .limit(50);

  return {
    variant: {
      variantId: v.variantId,
      productId: v.productId,
      productTitle: v.productTitle,
      variantTitle: variantTitleOf([v.option1, v.option2, v.option3], Number(v.variantCount)),
      sku: v.sku,
      hsnCode: v.hsnCode,
      priceAmount: v.priceAmount,
      costAmount: v.costAmount,
      trackBatches: v.trackBatches,
      lowStockThreshold: v.lowStockThreshold,
      effectiveLowStockThreshold: effectiveThreshold(v.lowStockThreshold, settings.lowStockThreshold),
    },
    totals,
    levels: levelRows.map((l) => ({ locationId: l.locationId, locationName: l.locationName, ...figures(l) })),
    batches: [...stocked, ...emptied].map((r) => batchOut(r.lot, r.locationName, today, settings.expiryWarningDays)),
    recentMovements: movements.map((m) => movementOut(m, false)),
  };
}

async function locationsOut(ids?: string[]) {
  const d = db!;
  // Qualified by hand: Drizzle leaves select-list columns unqualified in a single-table query,
  // which would bind to the subquery's own `id`.
  const locId = sql`${LOC}.${sql.identifier('id')}`;
  const rows = await d
    .select({
      id: LOC.id,
      name: LOC.name,
      code: LOC.code,
      address: LOC.address,
      isDefault: LOC.isDefault,
      isActive: LOC.isActive,
      createdAt: LOC.createdAt,
      skuCount: sql<number>`(select count(*)::int from ${L} il where il.location_id = ${locId} and il.on_hand > 0)`,
      unitsOnHand: sql<number>`(select coalesce(sum(il.on_hand), 0)::int from ${L} il where il.location_id = ${locId})`,
    })
    .from(LOC)
    .where(ids ? inArray(LOC.id, ids) : undefined)
    .orderBy(desc(LOC.isDefault), asc(LOC.name), asc(LOC.id));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    code: r.code,
    address: (r.address as Record<string, string> | null) ?? null,
    isDefault: r.isDefault,
    isActive: r.isActive,
    createdAt: iso(r.createdAt)!,
    skuCount: Number(r.skuCount),
    unitsOnHand: Number(r.unitsOnHand),
  }));
}

// ---------- inputs ----------

const listQuery = z.object({
  q: text(SEARCH_MAX).optional(),
  locationId: uuid.optional(),
  status: z.enum(['all', 'low', 'out', 'in_stock']).default('all'),
  trackBatches: z.enum(['true', 'false']).optional(),
  cursor: z.string().max(1000).optional(),
  limit: z.string().optional(),
});

const movementsQuery = z.object({
  variantId: uuid.optional(),
  locationId: uuid.optional(),
  kind: z.enum(schema.inventoryMovementKind.enumValues).optional(),
  referenceType: text(40).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  cursor: z.string().max(1000).optional(),
  limit: z.string().optional(),
});

const variantPatch = z
  .object({
    lowStockThreshold: z.number().int().min(0).max(1_000_000).nullable().optional(),
    trackBatches: z.boolean().optional(),
    costAmount: z.number().int().min(0).nullable().optional(),
    openingBatchNumber: batchNumber.optional(),
    openingExpiryDate: isoDate.optional(),
  })
  .strict();

const receiveInput = z.object({
  locationId: uuid,
  supplier: text(120).optional(),
  reference: text(120).optional(),
  note: text(500).optional(),
  lines: z
    .array(
      z.object({
        variantId: uuid,
        quantity: z.number().int().min(1).max(1_000_000),
        batchNumber: batchNumber.optional(),
        mfgDate: isoDate.optional(),
        expiryDate: isoDate.optional(),
        unitCostAmount: z.number().int().min(0).optional(),
      }),
    )
    .min(1)
    .max(200),
});

const ADJUST_REASONS = ['correction', 'damaged', 'expired', 'lost', 'theft', 'found', 'cycle_count', 'recall', 'other'] as const;

const adjustInput = z
  .object({
    variantId: uuid,
    locationId: uuid,
    batchId: uuid.optional(),
    kind: z.enum(['adjust', 'count', 'damage', 'write_off']),
    quantity: z.number().int().min(-1_000_000).max(1_000_000),
    reason: z.enum(ADJUST_REASONS),
    note: text(500).optional(),
  })
  .superRefine((v, ctx) => {
    const ok =
      v.kind === 'adjust' ? v.quantity !== 0 : v.kind === 'count' ? v.quantity >= 0 : v.quantity >= 1;
    if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: `not valid for ${v.kind}` });
  });

const transferInput = z.object({
  variantId: uuid,
  fromLocationId: uuid,
  toLocationId: uuid,
  quantity: z.number().int().min(1).max(1_000_000),
  batchId: uuid.optional(),
  note: text(500).optional(),
});

const batchesQuery = z.object({
  state: z.enum(['expiring', 'expired', 'all']).default('all'),
  withinDays: z.coerce.number().int().min(0).max(3650).optional(),
  locationId: uuid.optional(),
  q: text(SEARCH_MAX).optional(),
  cursor: z.string().max(1000).optional(),
  limit: z.string().optional(),
});

const batchPatch = z
  .object({
    batchNumber: batchNumber.optional(),
    mfgDate: isoDate.nullable().optional(),
    expiryDate: isoDate.nullable().optional(),
    supplier: text(120).nullable().optional(),
    notes: text(500).nullable().optional(),
    unitCostAmount: z.number().int().min(0).nullable().optional(),
  })
  .strict();

const importInput = z.object({
  locationId: uuid,
  mode: z.enum(['count', 'receive']),
  dryRun: z.boolean(),
  rows: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(100),
        // Range and lot details are checked per row, so a bad row is reported, not a 400.
        quantity: z.number(),
        batchNumber: z.string().trim().max(64).optional(),
        mfgDate: z.string().trim().max(20).optional(),
        expiryDate: z.string().trim().max(20).optional(),
        unitCostAmount: z.number().int().min(0).optional(),
      }),
    )
    .max(IMPORT_MAX_ROWS),
});

const settingsInput = z
  .object({
    lowStockThreshold: z.number().int().min(INVENTORY_SETTING_BOUNDS.lowStockThreshold[0]).max(INVENTORY_SETTING_BOUNDS.lowStockThreshold[1]),
    reservationMinutes: z.number().int().min(INVENTORY_SETTING_BOUNDS.reservationMinutes[0]).max(INVENTORY_SETTING_BOUNDS.reservationMinutes[1]),
    expiryWarningDays: z.number().int().min(INVENTORY_SETTING_BOUNDS.expiryWarningDays[0]).max(INVENTORY_SETTING_BOUNDS.expiryWarningDays[1]),
    minShelfLifeDays: z.number().int().min(INVENTORY_SETTING_BOUNDS.minShelfLifeDays[0]).max(INVENTORY_SETTING_BOUNDS.minShelfLifeDays[1]),
    requireExpiryForBatches: z.boolean(),
  })
  .partial()
  .strict();

const address = z.record(z.string().max(60), z.string().max(200)).nullable();
const locationCode = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'letters, digits, - and _')
  .nullable();

const locationCreate = z
  .object({
    name: z.string().trim().min(1).max(120),
    code: locationCode.optional(),
    address: address.optional(),
    isDefault: z.boolean().optional(),
  })
  .strict();

const locationPatch = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    code: locationCode.optional(),
    address: address.optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

/** Thrown to roll back an import that had errors, or a dry run. */
class ImportRollback extends Error {}

export async function inventoryAdminRoutes(app: FastifyInstance) {
  // ---------------- stock list ----------------
  app.get('/v1/admin/inventory', perm('inventory.read'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = listQuery.safeParse(req.query ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    const { q, locationId, status, trackBatches } = parsed.data;
    const limit = pageLimit(parsed.data.limit);
    const cursor = decodeCursor(parsed.data.cursor, 3);
    if (parsed.data.cursor && !cursor) return reply.code(400).send({ error: 'invalid_cursor' });

    const settings = await getInventorySettings(db);
    const today = storeDate();

    const lv = db.$with('lv').as(
      db
        .select({
          variantId: L.variantId,
          onHand: sql<number>`sum(${L.onHand})::int`.as('lv_on_hand'),
          available: sql<number>`sum(${L.available})::int`.as('lv_available'),
          committed: sql<number>`sum(${L.committed})::int`.as('lv_committed'),
          unavailable: sql<number>`sum(${L.unavailable})::int`.as('lv_unavailable'),
        })
        .from(L)
        .where(locationId ? eq(L.locationId, locationId) : undefined)
        .groupBy(L.variantId),
    );
    const onHand = sql<number>`coalesce(${lv.onHand}, 0)`;
    const available = sql<number>`coalesce(${lv.available}, 0)`;
    const committed = sql<number>`coalesce(${lv.committed}, 0)`;
    const unavailable = sql<number>`coalesce(${lv.unavailable}, 0)`;
    const threshold = sql<number>`coalesce(${V.lowStockThreshold}, ${settings.lowStockThreshold}::int)`;

    const base: SQL[] = [];
    if (q) {
      const like = likePattern(q);
      base.push(
        or(ilike(P.title, like), ilike(V.sku, like), ilike(V.option1, like), ilike(V.option2, like), ilike(V.option3, like))!,
      );
    }
    if (trackBatches) base.push(eq(V.trackBatches, trackBatches === 'true'));
    // Low and out (the status filter and the totals) count only what is on sale: active variants
    // of products that are not archived. The dashboard stock block (admin-reports.ts) uses the same rule.
    const onSale = sql`(${V.isActive} and ${P.status} <> 'archived')`;
    const isLow = sql`(${onSale} and ${available} > 0 and ${available} <= ${threshold})`;
    const isOut = sql`(${onSale} and ${available} <= 0)`;
    const statusCond =
      status === 'low' ? isLow : status === 'out' ? isOut : status === 'in_stock' ? sql`${available} > 0` : undefined;
    const cursorCond = cursor
      ? sql`(${P.title}, ${V.position}, ${V.id}) > (${String(cursor[0])}, ${Number(cursor[1])}::int, ${String(cursor[2])}::uuid)`
      : undefined;
    const locLot = locationId ? sql`and b.location_id = ${locationId}::uuid` : sql``;

    const rows = await db
      .with(lv)
      .select({
        variantId: V.id,
        productId: V.productId,
        productTitle: P.title,
        option1: V.option1,
        option2: V.option2,
        option3: V.option3,
        position: V.position,
        sku: V.sku,
        productStatus: P.status,
        trackBatches: V.trackBatches,
        lowStockThreshold: V.lowStockThreshold,
        costAmount: V.costAmount,
        onHand,
        available,
        committed,
        unavailable,
        variantCount: variantCountSql,
        imageUrl: sql<
          string | null
        >`(select pm.storage_path from ${schema.productMedia} pm where pm.product_id = ${V.productId} order by (pm.variant_id = ${V.id}) desc nulls last, pm.position asc limit 1)`,
        nextExpiry: sql<
          string | null
        >`(select min(b.expiry_date)::text from ${B} b where b.variant_id = ${V.id} and b.quantity > 0 and b.expired_at is null and b.expiry_date >= ${today}::date ${locLot})`,
      })
      .from(V)
      .innerJoin(P, eq(P.id, V.productId))
      .leftJoin(lv, eq(lv.variantId, V.id))
      .where(and(...base, statusCond, cursorCond))
      .orderBy(asc(P.title), asc(V.position), asc(V.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor = rows.length > limit && last ? encodeCursor([last.productTitle, last.position, last.variantId]) : null;

    const ids = page.map((r) => r.variantId);
    const levelRows = ids.length
      ? await db
          .select({
            variantId: L.variantId,
            locationId: L.locationId,
            locationName: LOC.name,
            onHand: L.onHand,
            available: L.available,
            committed: L.committed,
            unavailable: L.unavailable,
          })
          .from(L)
          .innerJoin(LOC, eq(LOC.id, L.locationId))
          .where(and(inArray(L.variantId, ids), locationId ? eq(L.locationId, locationId) : undefined))
          .orderBy(desc(LOC.isDefault), asc(LOC.name))
      : [];

    const [tot] = await db
      .with(lv)
      .select({
        variants: sql<number>`count(*)::int`,
        lowStock: sql<number>`(count(*) filter (where ${isLow}))::int`,
        outOfStock: sql<number>`(count(*) filter (where ${isOut}))::int`,
        stockValueAmount: sql<string>`coalesce(sum(${onHand}::bigint * coalesce(${V.costAmount}, 0)), 0)::bigint`,
      })
      .from(V)
      .innerJoin(P, eq(P.id, V.productId))
      .leftJoin(lv, eq(lv.variantId, V.id))
      .where(and(...base));
    const [exp] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(B)
      .innerJoin(V, eq(V.id, B.variantId))
      .innerJoin(P, eq(P.id, V.productId))
      .where(
        and(
          ...base,
          gt(B.quantity, 0),
          isNull(B.expiredAt),
          gte(B.expiryDate, today),
          lte(B.expiryDate, addDays(today, settings.expiryWarningDays)),
          locationId ? eq(B.locationId, locationId) : undefined,
        ),
      );

    return {
      items: page.map((r) => {
        const thr = effectiveThreshold(r.lowStockThreshold, settings.lowStockThreshold);
        const avail = Number(r.available);
        return {
          variantId: r.variantId,
          productId: r.productId,
          productTitle: r.productTitle,
          variantTitle: variantTitleOf([r.option1, r.option2, r.option3], Number(r.variantCount)),
          sku: r.sku,
          imageUrl: r.imageUrl ?? null,
          productStatus: r.productStatus,
          trackBatches: r.trackBatches,
          lowStockThreshold: thr,
          costAmount: r.costAmount,
          onHand: Number(r.onHand),
          available: avail,
          committed: Number(r.committed),
          unavailable: Number(r.unavailable),
          ...stockFlags(avail, thr),
          nextExpiry: r.nextExpiry ?? null,
          levels: levelRows
            .filter((l) => l.variantId === r.variantId)
            .map((l) => ({ locationId: l.locationId, locationName: l.locationName, ...figures(l) })),
        };
      }),
      nextCursor,
      totals: {
        variants: Number(tot?.variants ?? 0),
        lowStock: Number(tot?.lowStock ?? 0),
        outOfStock: Number(tot?.outOfStock ?? 0),
        expiringSoon: Number(exp?.n ?? 0),
        stockValueAmount: Number(tot?.stockValueAmount ?? 0),
      },
    };
  });

  // ---------------- ledger ----------------
  app.get('/v1/admin/inventory/movements', perm('inventory.read'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = movementsQuery.safeParse(req.query ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    const f = parsed.data;
    const limit = pageLimit(f.limit);
    const cursor = decodeCursor(f.cursor, 2);
    if (f.cursor && !cursor) return reply.code(400).send({ error: 'invalid_cursor' });

    const rows = await movementSelect()
      .where(
        and(
          f.variantId ? eq(M.variantId, f.variantId) : undefined,
          f.locationId ? eq(M.locationId, f.locationId) : undefined,
          f.kind ? eq(M.kind, f.kind) : undefined,
          f.referenceType ? eq(M.referenceType, f.referenceType) : undefined,
          f.from ? gte(M.createdAt, storeDayStart(f.from)) : undefined,
          f.to ? lt(M.createdAt, storeDayStart(addDays(f.to, 1))) : undefined,
          cursor ? sql`(${M.createdAt}, ${M.id}) < (${String(cursor[0])}::timestamptz, ${String(cursor[1])}::uuid)` : undefined,
        ),
      )
      .orderBy(desc(M.createdAt), desc(M.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((r) => movementOut(r, true)),
      nextCursor: rows.length > limit && last ? encodeCursor([last.cursorTs, last.id]) : null,
    };
  });

  // ---------------- receive ----------------
  app.post('/v1/admin/inventory/receive', perm('inventory.receive'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = receiveInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const staff = staffOf(req);
    const receiptId = randomUUID();
    const note = [input.reference, input.note].filter(Boolean).join(' · ') || null;

    return guarded(reply, () =>
      db!.transaction(async (tx) => {
        // Lines in variant order, so two receipts touching the same variants lock in one order.
        const ordered = input.lines.map((line, index) => ({ line, index })).sort((a, b) =>
          a.line.variantId < b.line.variantId ? -1 : a.line.variantId > b.line.variantId ? 1 : a.index - b.index,
        );
        let units = 0;
        for (const { line, index } of ordered) {
          try {
            await receiveStock(
              tx,
              { ...line, locationId: input.locationId, supplier: input.supplier ?? null },
              { referenceType: 'receipt', referenceId: receiptId, actorUserId: staff.userId, note },
            );
          } catch (err) {
            if (err instanceof InventoryError) throw withReceiveLine(err, index);
            throw err;
          }
          units += line.quantity;
        }
        await auditInTx(tx, req, {
          action: 'inventory.receive',
          entityType: 'receipt',
          entityId: receiptId,
          changes: {
            locationId: input.locationId,
            supplier: input.supplier ?? null,
            reference: input.reference ?? null,
            note: input.note ?? null,
            units,
            lines: input.lines,
          },
        });
        return { receiptId, lines: input.lines.length, units };
      }),
    );
  });

  // ---------------- adjust / count / damage / write off ----------------
  app.post('/v1/admin/inventory/adjust', perm('inventory.adjust'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = adjustInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const ctx: MovementContext = {
      referenceType: input.kind === 'count' ? 'count' : 'manual',
      actorUserId: staffOf(req).userId,
      reason: input.reason,
      note: input.note ?? null,
    };
    return guarded(reply, () =>
      db!.transaction(async (tx) => {
        const target = { variantId: input.variantId, locationId: input.locationId, batchId: input.batchId ?? null };
        const result =
          input.kind === 'adjust'
            ? await adjustStock(tx, { ...target, quantity: input.quantity }, ctx)
            : input.kind === 'count'
              ? await countStock(tx, { ...target, counted: input.quantity }, ctx)
              : input.kind === 'damage'
                ? await damageStock(tx, { ...target, quantity: input.quantity }, ctx)
                : await writeOffStock(tx, { ...target, quantity: input.quantity }, ctx);
        const [mv] = await tx
          .select({ onHand: M.deltaOnHand, available: M.deltaAvailable, committed: M.deltaCommitted, unavailable: M.deltaUnavailable })
          .from(M)
          .where(eq(M.id, result.movementId));
        const after = figures(result.level);
        const before = mv
          ? {
              onHand: after.onHand - mv.onHand,
              available: after.available - mv.available,
              committed: after.committed - mv.committed,
              unavailable: after.unavailable - mv.unavailable,
            }
          : null;
        await auditInTx(tx, req, {
          action: `inventory.${input.kind}`,
          entityType: 'variant',
          entityId: input.variantId,
          reason: input.reason,
          changes: {
            locationId: input.locationId,
            batchId: input.batchId ?? null,
            quantity: input.quantity,
            note: input.note ?? null,
            movementId: result.movementId,
            before,
            after,
          },
        });
        return { level: await levelOut(tx, result.level), movementId: result.movementId };
      }),
    );
  });

  // ---------------- transfer ----------------
  app.post('/v1/admin/inventory/transfer', perm('inventory.transfer'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = transferInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    return guarded(reply, () =>
      db!.transaction(async (tx) => {
        const result = await transferStock(
          tx,
          {
            variantId: input.variantId,
            fromLocationId: input.fromLocationId,
            toLocationId: input.toLocationId,
            quantity: input.quantity,
            batchId: input.batchId ?? null,
          },
          { referenceType: 'transfer', actorUserId: staffOf(req).userId, note: input.note ?? null },
        );
        await auditInTx(tx, req, {
          action: 'inventory.transfer',
          entityType: 'variant',
          entityId: input.variantId,
          changes: { ...input, transferId: result.transferId, from: figures(result.from), to: figures(result.to) },
        });
        return { from: await levelOut(tx, result.from), to: await levelOut(tx, result.to) };
      }),
    );
  });

  // ---------------- batches ----------------
  app.get('/v1/admin/inventory/batches', perm('inventory.read'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = batchesQuery.safeParse(req.query ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    const f = parsed.data;
    const limit = pageLimit(f.limit);
    const cursor = decodeCursor(f.cursor, 2);
    if (f.cursor && !cursor) return reply.code(400).send({ error: 'invalid_cursor' });
    const settings = await getInventorySettings(db);
    const today = storeDate();
    const within = f.withinDays ?? settings.expiryWarningDays;
    const expiryKey = sql<string>`coalesce(${B.expiryDate}, '9999-12-31'::date)`;

    const stateCond =
      f.state === 'expiring'
        ? and(gt(B.quantity, 0), isNull(B.expiredAt), gte(B.expiryDate, today), lte(B.expiryDate, addDays(today, within)))
        : f.state === 'expired'
          ? and(gt(B.quantity, 0), sql`(${B.expiredAt} is not null or ${B.expiryDate} < ${today}::date)`)
          : undefined;
    const qCond = f.q
      ? or(ilike(B.batchNumber, likePattern(f.q)), ilike(V.sku, likePattern(f.q)), ilike(P.title, likePattern(f.q)))
      : undefined;
    const cursorCond = cursor
      ? sql`(${expiryKey}, ${B.id}) > (${String(cursor[0])}::date, ${String(cursor[1])}::uuid)`
      : undefined;

    const rows = await db
      .select({
        lot: B,
        locationName: LOC.name,
        productTitle: P.title,
        option1: V.option1,
        option2: V.option2,
        option3: V.option3,
        sku: V.sku,
        variantCount: variantCountSql,
        key: sql<string>`${expiryKey}::text`,
      })
      .from(B)
      .innerJoin(LOC, eq(LOC.id, B.locationId))
      .innerJoin(V, eq(V.id, B.variantId))
      .innerJoin(P, eq(P.id, V.productId))
      .where(and(stateCond, qCond, f.locationId ? eq(B.locationId, f.locationId) : undefined, cursorCond))
      .orderBy(expiryKey, asc(B.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((r) => ({
        ...batchOut(r.lot, r.locationName, today, settings.expiryWarningDays),
        variantId: r.lot.variantId,
        productTitle: r.productTitle,
        variantTitle: variantTitleOf([r.option1, r.option2, r.option3], Number(r.variantCount)),
        sku: r.sku,
      })),
      nextCursor: rows.length > limit && last ? encodeCursor([last.key, last.lot.id]) : null,
    };
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/inventory/batches/:id', perm('inventory.adjust'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = batchPatch.safeParse(req.body ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    return guarded(reply, () =>
      db!.transaction(async (tx) => {
        const { before, after } = await updateBatchDetails(tx, req.params.id, parsed.data);
        const pick = (l: LotRow) => ({
          batchNumber: l.batchNumber,
          mfgDate: l.mfgDate,
          expiryDate: l.expiryDate,
          supplier: l.supplier,
          notes: l.notes,
          unitCostAmount: l.unitCostAmount,
        });
        await auditInTx(tx, req, {
          action: 'inventory.batch_update',
          entityType: 'batch',
          entityId: before.id,
          changes: { variantId: before.variantId, before: pick(before), after: pick(after) },
        });
        const settings = await getInventorySettings(tx);
        const [loc] = await tx.select({ name: LOC.name }).from(LOC).where(eq(LOC.id, after.locationId));
        return batchOut(after, loc?.name ?? '', storeDate(), settings.expiryWarningDays);
      }),
    );
  });

  // Recall: every order that received units of this lot number (any location it moved to).
  app.get<{ Params: { id: string } }>('/v1/admin/inventory/batches/:id/orders', perm('inventory.recall'), async (req, reply) => {
    if (!db) return noDb(reply);
    const [row] = await db
      .select({ lot: B, locationName: LOC.name })
      .from(B)
      .innerJoin(LOC, eq(LOC.id, B.locationId))
      .where(eq(B.id, req.params.id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: 'batch_not_found' });
    const lot = row.lot;
    const settings = await getInventorySettings(db);
    const A = schema.orderItemAllocations;
    const OI = schema.orderItems;
    const O = schema.orders;
    const sameLot = sql`(${A.batchId} in (select b2.id from ${B} b2 where b2.variant_id = ${lot.variantId}::uuid and b2.batch_number = ${lot.batchNumber})
      or (${OI.variantId} = ${lot.variantId}::uuid and ${A.batchNumber} = ${lot.batchNumber}))`;
    const items = await db
      .select({
        orderId: O.id,
        orderNumber: O.orderNumber,
        placedAt: sql<Date>`coalesce(${O.placedAt}, ${O.createdAt})`,
        quantity: sql<number>`sum(${A.quantity})::int`,
        status: O.status,
        customerName: sql<string | null>`coalesce(${O.shippingAddress}->>'name', ${schema.profiles.fullName})`,
      })
      .from(A)
      .innerJoin(OI, eq(OI.id, A.orderItemId))
      .innerJoin(O, eq(O.id, OI.orderId))
      .leftJoin(schema.profiles, eq(schema.profiles.id, O.customerId))
      .where(sameLot)
      .groupBy(O.id, schema.profiles.fullName)
      .orderBy(desc(sql`coalesce(${O.placedAt}, ${O.createdAt})`));
    return {
      batch: batchOut(lot, row.locationName, storeDate(), settings.expiryWarningDays),
      items: items.map((i) => ({
        orderId: i.orderId,
        orderNumber: i.orderNumber,
        placedAt: iso(i.placedAt)!,
        quantity: Number(i.quantity),
        status: i.status,
        customerName: i.customerName ?? null,
      })),
    };
  });

  // ---------------- export / import ----------------
  app.get('/v1/admin/inventory/export', perm('inventory.read'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = z.object({ locationId: uuid.optional() }).safeParse(req.query ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    const { locationId } = parsed.data;
    const settings = await getInventorySettings(db);
    const today = storeDate();

    const levels = await db
      .select({
        variantId: L.variantId,
        locationId: L.locationId,
        onHand: L.onHand,
        available: L.available,
        committed: L.committed,
        unavailable: L.unavailable,
        locationName: LOC.name,
        sku: V.sku,
        trackBatches: V.trackBatches,
        productTitle: P.title,
        option1: V.option1,
        option2: V.option2,
        option3: V.option3,
        variantCount: variantCountSql,
      })
      .from(L)
      .innerJoin(V, eq(V.id, L.variantId))
      .innerJoin(P, eq(P.id, V.productId))
      .innerJoin(LOC, eq(LOC.id, L.locationId))
      .where(locationId ? eq(L.locationId, locationId) : undefined)
      .orderBy(asc(P.title), asc(V.position), asc(V.id), asc(LOC.name));

    const trackedIds = [...new Set(levels.filter((l) => l.trackBatches).map((l) => l.variantId))];
    const lots = trackedIds.length
      ? await db
          .select()
          .from(B)
          .where(and(inArray(B.variantId, trackedIds), gt(B.quantity, 0), locationId ? eq(B.locationId, locationId) : undefined))
          .orderBy(sql`${B.expiryDate} asc nulls last`, asc(B.id))
      : [];
    const unav = await lotUnavailableUnits(
      db,
      lots.map((l) => l.id),
    );

    const out: (string | number | null)[][] = [];
    for (const l of levels) {
      const variant = variantTitleOf([l.option1, l.option2, l.option3], Number(l.variantCount));
      const lead = [l.sku, l.productTitle, variant, l.locationName];
      const here = l.trackBatches ? lots.filter((b) => b.variantId === l.variantId && b.locationId === l.locationId) : [];
      if (!here.length) {
        out.push([...lead, l.onHand, l.available, l.committed, l.unavailable, null, null, null]);
        continue;
      }
      // One row per lot; committed units are shown against the lots FEFO will draw them from.
      const split = splitLevelAcrossLots(
        l,
        here.map((b) => ({ ...b, unavailable: unav.get(b.id) ?? 0 })),
        today,
        settings.minShelfLifeDays,
      );
      for (const b of here) {
        const s = split.get(b.id)!;
        out.push([...lead, s.onHand, s.available, s.committed, s.unavailable, b.batchNumber, b.mfgDate, b.expiryDate]);
      }
    }
    const csv = toCsv(
      ['sku', 'product', 'variant', 'location', 'on_hand', 'available', 'committed', 'unavailable', 'batch', 'mfg_date', 'expiry_date'],
      out,
    );
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="inventory-${today}.csv"`)
      .header('cache-control', 'no-store')
      .send(csv);
  });

  app.post('/v1/admin/inventory/import', perm('inventory.adjust'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = importInput.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const staff = staffOf(req);

    const [loc] = await db.select().from(LOC).where(eq(LOC.id, input.locationId)).limit(1);
    if (!loc) return reply.code(404).send({ error: 'location_not_found' });
    if (!loc.isActive) return reply.code(409).send({ error: 'location_inactive' });

    const settings = await getInventorySettings(db);
    const today = storeDate();
    // SKUs match case-insensitively (spreadsheets are not careful about case); two variants whose
    // SKUs differ only by case make the row ambiguous.
    const skuKey = (s: string) => s.trim().toLowerCase();
    const skus = [...new Set(input.rows.map((r) => skuKey(r.sku)))];
    const found = skus.length
      ? await db
          .select({ id: V.id, sku: V.sku, trackBatches: V.trackBatches })
          .from(V)
          .where(inArray(sql`lower(trim(${V.sku}))`, skus))
      : [];
    const bySku = new Map<string, { id: string; trackBatches: boolean }[]>();
    for (const v of found) bySku.set(skuKey(v.sku!), [...(bySku.get(skuKey(v.sku!)) ?? []), v]);

    const errors: { row: number; sku: string; error: ImportErrorCode }[] = [];
    const dup = input.mode === 'count' ? duplicateCountRows(input.rows) : new Set<number>();
    const ready: { index: number; variantId: string }[] = [];
    input.rows.forEach((row, index) => {
      const matches = bySku.get(skuKey(row.sku)) ?? [];
      const error: ImportErrorCode | null =
        matches.length > 1
          ? 'ambiguous_sku'
          : dup.has(index)
            ? 'duplicate_row'
            : importRowError(row, matches[0], input.mode, settings, today);
      if (error) errors.push({ row: index + 1, sku: row.sku, error });
      else ready.push({ index, variantId: matches[0]!.id });
    });

    // Apply every valid row inside one transaction (in variant order, for lock order). Any error
    // anywhere, or a dry run, rolls the whole lot back: all-or-nothing, and a dry run reports
    // exactly what a real run would.
    ready.sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : a.index - b.index));
    const importId = randomUUID();
    const ctx: MovementContext = {
      referenceType: 'import',
      referenceId: importId,
      actorUserId: staff.userId,
      reason: input.mode === 'count' ? 'cycle_count' : null,
    };
    let units = 0;
    try {
      await db.transaction(async (tx) => {
        for (const { index, variantId } of ready) {
          const row = input.rows[index]!;
          const lot = row.batchNumber
            ? { batchNumber: row.batchNumber, mfgDate: row.mfgDate || null, expiryDate: row.expiryDate || null }
            : undefined;
          try {
            await tx.transaction(async (sp) => {
              if (input.mode === 'receive') {
                await receiveStock(
                  sp,
                  {
                    variantId,
                    locationId: input.locationId,
                    quantity: row.quantity,
                    batchNumber: lot?.batchNumber ?? null,
                    mfgDate: lot?.mfgDate ?? null,
                    expiryDate: lot?.expiryDate ?? null,
                    unitCostAmount: row.unitCostAmount ?? null,
                  },
                  ctx,
                );
              } else {
                await countStock(sp, { variantId, locationId: input.locationId, counted: row.quantity, lot }, ctx);
              }
            });
            units += row.quantity;
          } catch (err) {
            if (!(err instanceof InventoryError)) throw err;
            errors.push({ row: index + 1, sku: row.sku, error: err.code });
          }
        }
        if (errors.length || input.dryRun) throw new ImportRollback();
        await auditInTx(tx, req, {
          action: 'inventory.import',
          entityType: 'import',
          entityId: importId,
          changes: { locationId: input.locationId, mode: input.mode, rows: input.rows.length, units },
        });
      });
    } catch (err) {
      if (!(err instanceof ImportRollback)) throw err;
      errors.sort((a, b) => a.row - b.row);
      return { applied: 0, errors };
    }
    return { applied: input.rows.length, errors: [] };
  });

  // ---------------- one variant ----------------
  app.get<{ Params: { variantId: string } }>('/v1/admin/inventory/:variantId', perm('inventory.read'), async (req, reply) => {
    if (!db) return noDb(reply);
    const detail = await inventoryDetail(req.params.variantId);
    if (!detail) return reply.code(404).send({ error: 'variant_not_found' });
    return detail;
  });

  app.patch<{ Params: { variantId: string } }>(
    '/v1/admin/inventory/:variantId',
    perm('inventory.adjust'),
    async (req, reply) => {
      if (!db) return noDb(reply);
      const parsed = variantPatch.safeParse(req.body ?? {});
      if (!parsed.success) return invalid(reply, parsed.error);
      const input = parsed.data;
      const variantId = req.params.variantId;
      const result = await guarded(reply, () =>
        db!.transaction(async (tx) => {
          const [before] = await tx
            .select({ lowStockThreshold: V.lowStockThreshold, trackBatches: V.trackBatches, costAmount: V.costAmount })
            .from(V)
            .where(eq(V.id, variantId));
          if (!before) throw new InventoryError('variant_not_found', { variantId });
          let openedLots = 0;
          if (input.trackBatches !== undefined) {
            const r = await setBatchTracking(
              tx,
              variantId,
              input.trackBatches,
              { batchNumber: input.openingBatchNumber, expiryDate: input.openingExpiryDate },
              { referenceType: 'manual', actorUserId: staffOf(req).userId },
            );
            openedLots = r.openedLots;
          }
          const patch: { lowStockThreshold?: number | null; costAmount?: number | null } = {};
          if (input.lowStockThreshold !== undefined) patch.lowStockThreshold = input.lowStockThreshold;
          if (input.costAmount !== undefined) patch.costAmount = input.costAmount;
          if (Object.keys(patch).length) await tx.update(V).set(patch).where(eq(V.id, variantId));
          const after = {
            lowStockThreshold: patch.lowStockThreshold !== undefined ? patch.lowStockThreshold : before.lowStockThreshold,
            trackBatches: input.trackBatches ?? before.trackBatches,
            costAmount: patch.costAmount !== undefined ? patch.costAmount : before.costAmount,
          };
          await auditInTx(tx, req, {
            action: 'inventory.variant_update',
            entityType: 'variant',
            entityId: variantId,
            changes: {
              before,
              after,
              ...(openedLots ? { openingBatchNumber: input.openingBatchNumber, openingExpiryDate: input.openingExpiryDate ?? null, openedLots } : {}),
            },
          });
          return true;
        }),
      );
      if (result !== true) return result;
      return inventoryDetail(variantId);
    },
  );

  // ---------------- settings ----------------
  app.get('/v1/admin/inventory/settings', perm('settings.read'), async () => {
    if (!db) return parseInventorySettings(null);
    return getInventorySettings(db);
  });

  app.put('/v1/admin/inventory/settings', perm('inventory.settings'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = settingsInput.safeParse(req.body ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, 'inventory'))
        .for('update');
      const before: InventorySettings = parseInventorySettings(row?.value);
      const after: InventorySettings = parseInventorySettings({ ...before, ...parsed.data });
      await tx
        .insert(schema.settings)
        .values({ key: 'inventory', value: after, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: after, updatedAt: new Date() } });
      await auditInTx(tx, req, {
        action: 'settings.update',
        entityType: 'settings',
        entityId: 'inventory',
        changes: { before, after },
      });
      return after;
    });
  });

  // ---------------- locations ----------------
  app.get('/v1/admin/locations', perm('inventory.read'), async (_req, reply) => {
    if (!db) return noDb(reply);
    return { items: await locationsOut() };
  });

  app.post('/v1/admin/locations', perm('location.manage'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = locationCreate.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const result = await guarded(reply, () =>
      db!.transaction(async (tx) => {
        // Every location locked: setting a default is a store-wide change.
        const all = await tx.select({ id: LOC.id, code: LOC.code }).from(LOC).orderBy(asc(LOC.id)).for('update');
        if (input.code && all.some((l) => l.code === input.code)) throw new InventoryError('code_taken');
        const isDefault = input.isDefault === true || all.length === 0;
        if (isDefault) await tx.update(LOC).set({ isDefault: false }).where(eq(LOC.isDefault, true));
        const [created] = await tx
          .insert(LOC)
          .values({ name: input.name, code: input.code ?? null, address: input.address ?? null, isDefault })
          .returning();
        await auditInTx(tx, req, {
          action: 'location.create',
          entityType: 'location',
          entityId: created!.id,
          changes: { after: { name: input.name, code: input.code ?? null, address: input.address ?? null, isDefault } },
        });
        return created!.id;
      }),
    );
    if (typeof result !== 'string') return result;
    const [loc] = await locationsOut([result]);
    return reply.code(201).send(loc);
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/locations/:id', perm('location.manage'), async (req, reply) => {
    if (!db) return noDb(reply);
    const parsed = locationPatch.safeParse(req.body ?? {});
    if (!parsed.success) return invalid(reply, parsed.error);
    const input = parsed.data;
    const id = req.params.id;
    const result = await guarded(reply, () =>
      db!.transaction(async (tx) => {
        const all = await tx.select().from(LOC).orderBy(asc(LOC.id)).for('update');
        const loc = all.find((l) => l.id === id);
        if (!loc) throw new InventoryError('location_not_found', { locationId: id });
        if (input.code && input.code !== loc.code && all.some((l) => l.code === input.code)) {
          throw new InventoryError('code_taken');
        }
        const willBeActive = input.isActive ?? loc.isActive;
        const willBeDefault = input.isDefault ?? loc.isDefault;
        // There is always one default location, and it is active: move the default by setting it elsewhere.
        if (loc.isDefault && (input.isDefault === false || input.isActive === false)) {
          throw new InventoryError('default_location', { locationId: id });
        }
        if (willBeDefault && !willBeActive) throw new InventoryError('location_inactive', { locationId: id });
        if (input.isActive === false && loc.isActive) {
          const [held] = await tx
            .select({ units: sql<number>`coalesce(sum(${L.onHand}), 0)::int` })
            .from(L)
            .where(eq(L.locationId, id));
          if (Number(held?.units ?? 0) > 0) throw new InventoryError('location_has_stock', { locationId: id });
        }
        if (input.isDefault === true && !loc.isDefault) {
          await tx.update(LOC).set({ isDefault: false }).where(eq(LOC.isDefault, true));
        }
        const patch = {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        };
        if (Object.keys(patch).length) await tx.update(LOC).set(patch).where(eq(LOC.id, id));
        const pick = (l: typeof loc) => ({ name: l.name, code: l.code, address: l.address, isDefault: l.isDefault, isActive: l.isActive });
        await auditInTx(tx, req, {
          action: 'location.update',
          entityType: 'location',
          entityId: id,
          changes: { before: pick(loc), after: pick({ ...loc, ...patch }) },
        });
        return id;
      }),
    );
    if (typeof result !== 'string') return result;
    const [out] = await locationsOut([id]);
    return out;
  });
}
