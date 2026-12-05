/**
 * Pure stock rules (docs/store-operations.md §1–2): movement deltas, FEFO lot planning, batch
 * expiry state, thresholds, CSV escaping, import-row validation and list cursors.
 *
 * No database and no clock of its own: callers pass `today` (a `YYYY-MM-DD` store date), so
 * every rule here is unit-tested (src/inventory.test.ts). lib/inventory.ts applies them inside
 * the caller's transaction.
 */
import type { inventoryMovementKind } from '@store/db';

export type MovementKind = (typeof inventoryMovementKind.enumValues)[number];

/** The four figures of an inventory_levels row. Invariant: available = onHand − committed − unavailable. */
export interface StockFigures {
  onHand: number;
  available: number;
  committed: number;
  unavailable: number;
}

/** Signed change to each figure. */
export type StockDeltas = StockFigures;

export const ZERO_DELTAS: StockDeltas = Object.freeze({ onHand: 0, available: 0, committed: 0, unavailable: 0 });

// ---------- errors ----------

/** Error codes the inventory API answers with (`{ error: code }`). */
export type InventoryErrorCode =
  | 'insufficient_available'
  | 'insufficient_unavailable'
  | 'insufficient_committed'
  | 'insufficient_on_hand'
  | 'batch_required'
  | 'expiry_required'
  | 'batch_expired'
  | 'batch_dates_mismatch'
  | 'batch_number_taken'
  | 'batch_tracked'
  | 'batches_hold_stock'
  | 'unavailable_stock'
  | 'opening_batch_required'
  | 'invalid_date'
  | 'location_inactive'
  | 'location_has_stock'
  | 'default_location'
  | 'code_taken'
  | 'same_location'
  | 'variant_not_found'
  | 'location_not_found'
  | 'batch_not_found'
  | 'stock_changed';

const NOT_FOUND: readonly InventoryErrorCode[] = ['variant_not_found', 'location_not_found', 'batch_not_found'];
const BAD_INPUT: readonly InventoryErrorCode[] = [
  'batch_required',
  'expiry_required',
  'batch_expired',
  'batch_dates_mismatch',
  'invalid_date',
  'same_location',
  'opening_batch_required',
];

/** HTTP status for an inventory error: 404 not found, 400 invalid input, 409 state conflict. */
export function inventoryErrorStatus(code: InventoryErrorCode): 400 | 404 | 409 {
  if (NOT_FOUND.includes(code)) return 404;
  if (BAD_INPUT.includes(code)) return 400;
  return 409;
}

/**
 * A stock rule refused the change. Thrown inside the caller's transaction so it rolls back;
 * routes turn it into `{ error: code, ...details }` with `status`.
 */
export class InventoryError extends Error {
  readonly code: InventoryErrorCode;
  readonly details: Record<string, unknown>;
  constructor(code: InventoryErrorCode, details: Record<string, unknown> = {}) {
    super(code);
    this.name = 'InventoryError';
    this.code = code;
    this.details = details;
  }
  get status(): 400 | 404 | 409 {
    return inventoryErrorStatus(this.code);
  }
  body(): Record<string, unknown> {
    return { error: this.code, ...this.details };
  }
}

/**
 * A goods-in refusal, tagged with the 0-based index of the receipt line it is about (`line`), so
 * the admin can mark that line. Location refusals are about the whole receipt and stay untagged.
 */
export function withReceiveLine(err: InventoryError, line: number): InventoryError {
  if (err.code === 'location_not_found' || err.code === 'location_inactive') return err;
  return new InventoryError(err.code, { ...err.details, line });
}

// ---------- movement deltas ----------

/**
 * The signed change each kind makes to a level, for `quantity` units (contract §1 table).
 * `quantity` is positive, except for 'adjust' where its sign is the direction. 'count' depends
 * on the current figure: use countDeltas.
 */
export function kindDeltas(kind: Exclude<MovementKind, 'count'>, quantity: number): StockDeltas {
  if (!Number.isInteger(quantity)) throw new RangeError('quantity must be an integer');
  if (kind !== 'adjust' && quantity < 0) throw new RangeError(`${kind} quantity must be ≥ 0`);
  const n = quantity;
  switch (kind) {
    case 'receive':
    case 'return_restock':
    case 'transfer_in':
    case 'adjust':
      return { onHand: n, available: n, committed: 0, unavailable: 0 };
    case 'transfer_out':
      return { onHand: -n, available: -n, committed: 0, unavailable: 0 };
    case 'reserve':
      return { onHand: 0, available: -n, committed: n, unavailable: 0 };
    case 'release':
      return { onHand: 0, available: n, committed: -n, unavailable: 0 };
    case 'commit':
      return { onHand: -n, available: 0, committed: -n, unavailable: 0 };
    case 'return_damaged':
      return { onHand: n, available: 0, committed: 0, unavailable: n };
    case 'damage':
    case 'expire':
      return { onHand: 0, available: -n, committed: 0, unavailable: n };
    case 'write_off':
      return { onHand: -n, available: 0, committed: 0, unavailable: -n };
  }
}

/** A stock count sets on hand to `counted`; the difference lands on available. */
export function countDeltas(currentOnHand: number, counted: number): StockDeltas {
  if (!Number.isInteger(counted) || counted < 0) throw new RangeError('counted must be an integer ≥ 0');
  const d = counted - currentOnHand;
  return { onHand: d, available: d, committed: 0, unavailable: 0 };
}

/** Units a movement row records: always ≥ 0, the deltas carry the direction. */
export function movementQuantity(kind: MovementKind, deltas: StockDeltas): number {
  if (kind === 'reserve' || kind === 'release') return Math.abs(deltas.committed);
  if (kind === 'damage' || kind === 'expire' || kind === 'write_off' || kind === 'return_damaged') {
    return Math.abs(deltas.unavailable);
  }
  return Math.abs(deltas.onHand);
}

export function applyDeltas(level: StockFigures, d: StockDeltas): StockFigures {
  return {
    onHand: level.onHand + d.onHand,
    available: level.available + d.available,
    committed: level.committed + d.committed,
    unavailable: level.unavailable + d.unavailable,
  };
}

/**
 * The error a change would cause, or null. Only figures the change moves are checked, so a row
 * that was already off (legacy data) can still be corrected rather than locking up.
 */
export function deltaProblem(level: StockFigures, d: StockDeltas): InventoryErrorCode | null {
  const next = applyDeltas(level, d);
  if (d.available !== 0 && next.available < 0) return 'insufficient_available';
  if (d.unavailable !== 0 && next.unavailable < 0) return 'insufficient_unavailable';
  if (d.committed !== 0 && next.committed < 0) return 'insufficient_committed';
  if (d.onHand !== 0 && next.onHand < 0) return 'insufficient_on_hand';
  return null;
}

/** Sum of the deltas of a list of movements — replaying a level's ledger. */
export function replayMovements(rows: StockDeltas[], from: StockFigures = ZERO_DELTAS): StockFigures {
  return rows.reduce<StockFigures>((acc, d) => applyDeltas(acc, d), { ...from });
}

// ---------- dates (store time zone) ----------

/** Dates are calendar days in the store time zone (contract conventions). */
export const STORE_TIME_ZONE = 'Asia/Kolkata';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** The calendar date of `now` in the store time zone, `YYYY-MM-DD`. */
export function storeDate(now: Date = new Date(), timeZone: string = STORE_TIME_ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function utcDay(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new RangeError(`not a YYYY-MM-DD date: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDay(to) - utcDay(from)) / DAY_MS);
}

export function addDays(iso: string, days: number): string {
  return new Date(utcDay(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Start of a store calendar day as an instant (IST is a fixed UTC+05:30, no daylight saving). */
export function storeDayStart(iso: string): Date {
  return new Date(`${iso}T00:00:00+05:30`);
}

// ---------- settings ----------

export interface InventorySettings {
  lowStockThreshold: number;
  reservationMinutes: number;
  expiryWarningDays: number;
  minShelfLifeDays: number;
  requireExpiryForBatches: boolean;
}

export const DEFAULT_INVENTORY_SETTINGS: InventorySettings = Object.freeze({
  lowStockThreshold: 5,
  reservationMinutes: 15,
  expiryWarningDays: 90,
  minShelfLifeDays: 0,
  requireExpiryForBatches: true,
});

/** Bounds a stored or submitted setting must fall in. */
export const INVENTORY_SETTING_BOUNDS = {
  lowStockThreshold: [0, 100_000],
  reservationMinutes: [5, 1440],
  expiryWarningDays: [0, 3650],
  minShelfLifeDays: [0, 3650],
} as const;

/** Stored `settings.inventory` merged over the defaults; out-of-range or wrong-typed values fall back. */
export function parseInventorySettings(raw: unknown): InventorySettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: InventorySettings = { ...DEFAULT_INVENTORY_SETTINGS };
  for (const key of Object.keys(INVENTORY_SETTING_BOUNDS) as (keyof typeof INVENTORY_SETTING_BOUNDS)[]) {
    const v = src[key];
    const [min, max] = INVENTORY_SETTING_BOUNDS[key];
    if (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max) out[key] = v;
  }
  if (typeof src.requireExpiryForBatches === 'boolean') out.requireExpiryForBatches = src.requireExpiryForBatches;
  return out;
}

// ---------- thresholds ----------

/** The variant's own threshold, else the store default. */
export function effectiveThreshold(variantThreshold: number | null | undefined, storeDefault: number): number {
  return variantThreshold ?? storeDefault;
}

/** Low means 0 < available ≤ threshold; out means available ≤ 0. */
export function stockFlags(available: number, threshold: number): { isLow: boolean; isOut: boolean } {
  return { isLow: available > 0 && available <= threshold, isOut: available <= 0 };
}

// ---------- batches ----------

export type BatchState = 'ok' | 'expiring' | 'expired';

/** A lot's expiry state on `today`. Expired means past its expiry date (or already moved by the job). */
export function batchState(
  lot: { expiryDate: string | null; expiredAt?: Date | string | null },
  today: string,
  warningDays: number,
): { state: BatchState; daysToExpiry: number | null } {
  const daysToExpiry = lot.expiryDate ? daysBetween(today, lot.expiryDate) : null;
  if (lot.expiredAt || (daysToExpiry != null && daysToExpiry < 0)) return { state: 'expired', daysToExpiry };
  if (daysToExpiry != null && daysToExpiry <= warningDays) return { state: 'expiring', daysToExpiry };
  return { state: 'ok', daysToExpiry };
}

/** How a lot ranks for selling: 'sellable' first, 'short_dated' (inside minShelfLifeDays) only as a fallback. */
export type LotTier = 'sellable' | 'short_dated' | 'expired';

export function lotTier(
  lot: { expiryDate: string | null; expiredAt?: Date | string | null },
  today: string,
  minShelfLifeDays: number,
): LotTier {
  if (lot.expiredAt) return 'expired';
  if (!lot.expiryDate) return 'sellable';
  const d = daysBetween(today, lot.expiryDate);
  if (d < 0) return 'expired';
  if (d < minShelfLifeDays) return 'short_dated';
  return 'sellable';
}

export interface FefoLot {
  id: string;
  expiryDate: string | null;
  expiredAt?: Date | string | null;
  receivedAt?: Date | string | null;
  /** Units of this lot that are not unavailable (quantity − its damaged/expired units). */
  sellable: number;
}

export interface FefoTake {
  lotId: string;
  quantity: number;
  tier: LotTier;
}

const TIER_RANK: Record<LotTier, number> = { sellable: 0, short_dated: 1, expired: 2 };

function time(v: Date | string | null | undefined): number {
  if (!v) return 0;
  return v instanceof Date ? v.getTime() : new Date(v).getTime();
}

/** FEFO order: sellable before short-dated before expired; earliest expiry first; null expiry last. */
export function sortFefo<T extends FefoLot>(lots: T[], today: string, minShelfLifeDays: number): T[] {
  return [...lots].sort((a, b) => {
    const ta = TIER_RANK[lotTier(a, today, minShelfLifeDays)];
    const tb = TIER_RANK[lotTier(b, today, minShelfLifeDays)];
    if (ta !== tb) return ta - tb;
    if (a.expiryDate !== b.expiryDate) {
      if (a.expiryDate == null) return 1;
      if (b.expiryDate == null) return -1;
      return a.expiryDate < b.expiryDate ? -1 : 1;
    }
    const ra = time(a.receivedAt);
    const rb = time(b.receivedAt);
    if (ra !== rb) return ra - rb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Which lots `quantity` units come from, first-expiry first-out. Only sellable lots are used
 * unless `fallback` is set — then short-dated and finally expired lots cover what is left
 * (used when a paid order must be committed and the sellable lots ran out since it reserved).
 */
export function planFefo(
  lots: FefoLot[],
  quantity: number,
  today: string,
  minShelfLifeDays: number,
  opts: { fallback?: boolean } = {},
): { takes: FefoTake[]; shortfall: number } {
  let remaining = Math.max(0, quantity);
  const takes: FefoTake[] = [];
  for (const lot of sortFefo(lots, today, minShelfLifeDays)) {
    if (remaining <= 0) break;
    const tier = lotTier(lot, today, minShelfLifeDays);
    if (tier !== 'sellable' && !opts.fallback) continue;
    const take = Math.min(Math.max(0, lot.sellable), remaining);
    if (take <= 0) continue;
    takes.push({ lotId: lot.id, quantity: take, tier });
    remaining -= take;
  }
  return { takes, shortfall: remaining };
}

/** Units of a location's lots that FEFO may sell. */
export function fefoCapacity(lots: FefoLot[], today: string, minShelfLifeDays: number): number {
  return lots.reduce(
    (s, l) => (lotTier(l, today, minShelfLifeDays) === 'sellable' ? s + Math.max(0, l.sellable) : s),
    0,
  );
}

/**
 * Units a checkout may reserve at one location. For a batch-tracked variant, committed units
 * will be drawn from the sellable lots too, so the lots must cover them as well.
 */
export function reservableAt(level: Pick<StockFigures, 'available' | 'committed'>, sellableLotUnits: number | null): number {
  const base = Math.max(0, level.available);
  if (sellableLotUnits == null) return base;
  return Math.max(0, Math.min(base, sellableLotUnits - Math.max(0, level.committed)));
}

/** Spread `quantity` over places in order, each up to its capacity. */
export function planTakes<T extends { capacity: number }>(places: T[], quantity: number): { place: T; quantity: number }[] {
  let remaining = Math.max(0, quantity);
  const out: { place: T; quantity: number }[] = [];
  for (const place of places) {
    if (remaining <= 0) break;
    const take = Math.min(Math.max(0, place.capacity), remaining);
    if (take <= 0) continue;
    out.push({ place, quantity: take });
    remaining -= take;
  }
  return out;
}

/**
 * planTakes for units that must all be found (commit and release of an order's reserved units):
 * when the places hold fewer than `quantity`, nothing is planned and `code` is thrown. Applying
 * less than asked would quietly take units held for other orders.
 */
export function planAll<T extends { capacity: number }>(
  places: T[],
  quantity: number,
  code: InventoryErrorCode,
  details: Record<string, unknown> = {},
): { place: T; quantity: number }[] {
  const takes = planTakes(places, quantity);
  const held = takes.reduce((s, t) => s + t.quantity, 0);
  if (held < Math.max(0, quantity)) throw new InventoryError(code, { ...details, requested: quantity, held });
  return takes;
}

/**
 * Returned units go back into the lots the order item was sold from, in allocation order, each
 * up to what it supplied; the remainder (no allocations, or more returned than recorded) goes to
 * the newest lot.
 */
export function planReturnLots(
  allocations: { batchId: string | null; quantity: number }[],
  quantity: number,
): { takes: { batchId: string; quantity: number }[]; remainder: number } {
  const merged = new Map<string, number>();
  for (const a of allocations) {
    if (!a.batchId || a.quantity <= 0) continue;
    merged.set(a.batchId, (merged.get(a.batchId) ?? 0) + a.quantity);
  }
  const takes = planTakes(
    [...merged].map(([batchId, capacity]) => ({ batchId, capacity })),
    quantity,
  ).map((t) => ({ batchId: t.place.batchId, quantity: t.quantity }));
  const placed = takes.reduce((s, t) => s + t.quantity, 0);
  return { takes, remainder: Math.max(0, quantity) - placed };
}

/**
 * A location's four figures split over its lots, for the CSV export: committed units are
 * attributed to the lots FEFO will draw them from, so the lot rows add up to the level.
 */
export function splitLevelAcrossLots(
  level: StockFigures,
  lots: { id: string; quantity: number; unavailable: number; expiryDate: string | null; expiredAt?: Date | string | null; receivedAt?: Date | string | null }[],
  today: string,
  minShelfLifeDays: number,
): Map<string, StockFigures> {
  const fefoLots = lots.map((l) => ({ ...l, sellable: Math.max(0, l.quantity - l.unavailable) }));
  const { takes } = planFefo(fefoLots, level.committed, today, minShelfLifeDays, { fallback: true });
  const committedBy = new Map(takes.map((t) => [t.lotId, t.quantity]));
  const out = new Map<string, StockFigures>();
  for (const l of fefoLots) {
    const committed = committedBy.get(l.id) ?? 0;
    out.set(l.id, {
      onHand: l.quantity,
      unavailable: l.unavailable,
      committed,
      available: l.sellable - committed,
    });
  }
  return out;
}

// ---------- receiving and import validation ----------

/**
 * What is wrong with the lot details of a receipt (or of a new lot created by a count), or null.
 * Untracked variants ignore lot details.
 */
export function lotInputError(
  input: { trackBatches: boolean; batchNumber?: string | null; mfgDate?: string | null; expiryDate?: string | null },
  settings: Pick<InventorySettings, 'requireExpiryForBatches'>,
  today: string,
): InventoryErrorCode | null {
  if (!input.trackBatches) return null;
  if (!input.batchNumber || !input.batchNumber.trim()) return 'batch_required';
  if (input.mfgDate && !isIsoDate(input.mfgDate)) return 'invalid_date';
  if (input.expiryDate && !isIsoDate(input.expiryDate)) return 'invalid_date';
  if (!input.expiryDate && settings.requireExpiryForBatches) return 'expiry_required';
  if (input.expiryDate && daysBetween(today, input.expiryDate) < 0) return 'batch_expired';
  if (input.mfgDate && input.expiryDate && input.mfgDate > input.expiryDate) return 'invalid_date';
  if (input.mfgDate && daysBetween(today, input.mfgDate) > 0) return 'invalid_date';
  return null;
}

/** An existing lot takes more units only if the dates the receipt gives match its own. */
export function lotDatesMatch(
  existing: { mfgDate: string | null; expiryDate: string | null },
  input: { mfgDate?: string | null; expiryDate?: string | null },
): boolean {
  if (input.mfgDate && input.mfgDate !== existing.mfgDate) return false;
  if (input.expiryDate && input.expiryDate !== existing.expiryDate) return false;
  return true;
}

export interface ImportRow {
  sku: string;
  quantity: number;
  batchNumber?: string;
  mfgDate?: string;
  expiryDate?: string;
  unitCostAmount?: number;
}

/** unknown_sku: no variant has it; ambiguous_sku: more than one variant has it. */
export type ImportErrorCode = InventoryErrorCode | 'unknown_sku' | 'ambiguous_sku' | 'invalid_quantity' | 'duplicate_row';

export const IMPORT_MAX_ROWS = 2000;

/**
 * Checks one import row that need no database lock: SKU known, quantity in range, lot details.
 * `variant` is the variant the SKU resolved to. Lot-date mismatches and figure checks happen
 * when the row is applied (still inside the all-or-nothing transaction).
 */
export function importRowError(
  row: ImportRow,
  variant: { trackBatches: boolean } | undefined,
  mode: 'count' | 'receive',
  settings: Pick<InventorySettings, 'requireExpiryForBatches'>,
  today: string,
): ImportErrorCode | null {
  if (!variant) return 'unknown_sku';
  const min = mode === 'receive' ? 1 : 0;
  if (!Number.isInteger(row.quantity) || row.quantity < min || row.quantity > 1_000_000) return 'invalid_quantity';
  if (!variant.trackBatches) return null;
  if (mode === 'count') {
    // A count names an existing lot; its dates are only needed if the lot is new (checked on apply).
    if (!row.batchNumber || !row.batchNumber.trim()) return 'batch_required';
    if (row.mfgDate && !isIsoDate(row.mfgDate)) return 'invalid_date';
    if (row.expiryDate && !isIsoDate(row.expiryDate)) return 'invalid_date';
    return null;
  }
  return lotInputError({ trackBatches: true, ...row }, settings, today);
}

/** Indexes of count rows that repeat an earlier SKU + lot (a count sets a figure, so twice is ambiguous). */
export function duplicateCountRows(rows: ImportRow[]): Set<number> {
  const seen = new Set<string>();
  const dup = new Set<number>();
  rows.forEach((r, i) => {
    const key = `${r.sku.trim().toLowerCase()}\u0000${(r.batchNumber ?? '').trim().toLowerCase()}`;
    if (seen.has(key)) dup.add(i);
    else seen.add(key);
  });
  return dup;
}

// ---------- CSV ----------

/**
 * One CSV cell (RFC 4180 quoting). Text starting with = + - @ (or a tab / carriage return) is
 * prefixed with ' so a spreadsheet does not run it as a formula (CSV injection). Numbers are
 * written as they are.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function csvLine(values: (string | number | null | undefined)[]): string {
  return values.map(csvCell).join(',');
}

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [csvLine(header), ...rows.map(csvLine)].join('\r\n') + '\r\n';
}

// ---------- list helpers ----------

/** Opaque list cursor: the sort key of the last row returned. */
export function encodeCursor(values: (string | number | null)[]): string {
  return Buffer.from(JSON.stringify(values), 'utf8').toString('base64url');
}

/** The values of a cursor, or null if it is missing or not one we issued. */
export function decodeCursor(cursor: string | undefined | null, length: number): (string | number | null)[] | null {
  if (!cursor) return null;
  try {
    const v = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
    if (!Array.isArray(v) || v.length !== length) return null;
    if (!v.every((x) => x === null || typeof x === 'string' || typeof x === 'number')) return null;
    return v as (string | number | null)[];
  } catch {
    return null;
  }
}

/** `?limit=`: default 50, clamped to 1–200. */
export function pageLimit(raw: unknown): number {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(n)) return 50;
  return Math.min(200, Math.max(1, Math.trunc(n)));
}

/** Variant label from its option values; null for a product with a single variant. */
export function variantTitleOf(options: (string | null | undefined)[], variantCount: number): string | null {
  if (variantCount <= 1) return null;
  const parts = options.map((o) => o?.trim()).filter((o): o is string => !!o);
  return parts.length ? parts.join(' / ') : null;
}

// ---------- orders ----------

/**
 * What an order currently holds in stock: 'reserved' (committed figure, units still on hand),
 * 'committed' (units already left on hand), or 'none'. Prepaid orders commit when paid; COD
 * orders when delivered (and their payment becomes 'paid' then).
 */
export function orderStockState(paymentStatus: string): 'reserved' | 'committed' | 'none' {
  switch (paymentStatus) {
    case 'pending':
    case 'cod_pending':
      return 'reserved';
    case 'paid':
    case 'partially_refunded':
    case 'refunded':
      return 'committed';
    default:
      return 'none';
  }
}

/** Per-line result of re-reserving a checkout that was paid after its reservation expired. */
export interface ShortfallLine {
  orderItemId: string;
  variantId: string;
  ordered: number;
  reserved: number;
}

export function shortfallOf(lines: ShortfallLine[]): (ShortfallLine & { short: number })[] {
  return lines.filter((l) => l.reserved < l.ordered).map((l) => ({ ...l, short: l.ordered - l.reserved }));
}

/**
 * Units of an order line held in stock: its quantity less the units a late payment could not
 * reserve again (order_items.stock_short_qty). Every commit, release and restock of the line moves
 * exactly this many, so an order never takes or gives back units it does not hold.
 */
export function heldUnits(line: { quantity: number; stockShortQty?: number | null }): number {
  return Math.max(0, line.quantity - Math.max(0, line.stockShortQty ?? 0));
}

// ---------- product form ----------

/**
 * The product form's stock edit as a change: the figure typed less the figure the form loaded,
 * so units orders took while the form was open stay taken. Null when that change would take the
 * variant's available stock (across locations, as it is now) below zero: the caller refuses with
 * 'stock_changed' and the form reloads.
 */
export function productFormDelta(nowAvailable: number, typed: number, loaded: number): number | null {
  const delta = typed - loaded;
  if (delta === 0) return 0;
  return nowAvailable + delta < 0 ? null : delta;
}
