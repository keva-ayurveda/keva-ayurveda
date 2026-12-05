/**
 * Server-authoritative pricing (Backend §9 + §11). Loads store config, shipping rates and
 * eligible discounts from the DB, then delegates the arithmetic to the shared pure function in
 * @store/core so the storefront preview and the charged amount never drift.
 */
import { db, schema } from '@store/db';
import { eq, notLike } from 'drizzle-orm';
import {
  FEATURE_FLAGS,
  computeTotals,
  type CartLineInput,
  type PaymentMethod,
  type ResolvedDiscount,
  type Totals,
} from '@store/core';
import { countCustomerRedemptions, type RedemptionCustomer } from './discount-redemptions';
import { loadFeatureFlags } from './feature-flags';

export interface StoreConfig {
  gstRateBps: number;
  taxInclusive: boolean;
  /** COD offered: the `cod` feature flag is on AND Settings → COD has it available. */
  codEnabled: boolean;
  codMinAmount: number;
  codMaxAmount: number;
  /** Paid online before a COD order is confirmed (Backend §9 anti-RTO gate); 0 disables the gate. */
  codAdvanceAmount: number;
  shippingBaseAmount: number;
  freeShippingOnPrepaid: boolean;
}

const DEFAULT_CONFIG: StoreConfig = {
  gstRateBps: 500, // 5%
  taxInclusive: true,
  codEnabled: FEATURE_FLAGS.cod.defaultEnabled,
  codMinAmount: 20000, // ₹200
  codMaxAmount: 500000, // ₹5,000
  codAdvanceAmount: 20000, // ₹200
  shippingBaseAmount: 19900, // ₹199
  freeShippingOnPrepaid: true,
};

type DiscountRow = typeof schema.discounts.$inferSelect;

/**
 * Store config and the active-discount list are store-wide, change only when an admin edits
 * them, and are read on every cart, checkout and order call. Left uncached they cost a
 * cross-region round trip on the critical path of every add-to-cart. Admin writes call
 * `invalidatePricingCache()`, so the TTL is only a backstop for changes made out of band.
 */
const CACHE_TTL_MS = 30_000;

let configCache: { at: number; value: StoreConfig } | null = null;
let configInflight: Promise<StoreConfig> | null = null;
let discountCache: { at: number; value: DiscountRow[] } | null = null;
let discountInflight: Promise<DiscountRow[]> | null = null;

/** Drop the cached store config and discount list. Called by the admin write paths. */
export function invalidatePricingCache(): void {
  configCache = null;
  discountCache = null;
}

/** Read tax/COD settings + the active shipping rate from the DB (falls back to sane defaults). */
export async function loadStoreConfig(): Promise<StoreConfig> {
  if (!db) return DEFAULT_CONFIG;
  if (configCache && Date.now() - configCache.at < CACHE_TTL_MS) return configCache.value;
  // A burst of concurrent adds on a cold cache should issue one query between them, not one each.
  if (configInflight) return configInflight;

  const load = (async (): Promise<StoreConfig> => {
    // Independent reads — issued together, because the DB is a cross-region round trip and
    // awaiting them one after the other doubles the wait for no reason.
    const [rows, rates, flags] = await Promise.all([
      // Not the nightly payment reconciliation reports (one row per day, jobs/reconcile-payments.ts).
      db!.select().from(schema.settings).where(notLike(schema.settings.key, 'reconciliation:%')),
      db!
        .select()
        .from(schema.shippingRates)
        .where(eq(schema.shippingRates.isActive, true))
        .limit(1),
      loadFeatureFlags(),
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value as any]));
    const tax = map.tax ?? {};
    const cod = map.cod ?? {};
    const [rate] = rates;
    const value: StoreConfig = {
      gstRateBps: Math.round((tax.gstRate ?? 5) * 100),
      taxInclusive: tax.inclusive ?? true,
      codEnabled: flags.cod && (cod.enabled ?? true),
      codMinAmount: cod.minOrderAmount ?? DEFAULT_CONFIG.codMinAmount,
      codMaxAmount: cod.maxOrderAmount ?? DEFAULT_CONFIG.codMaxAmount,
      codAdvanceAmount: cod.advanceAmount ?? DEFAULT_CONFIG.codAdvanceAmount,
      shippingBaseAmount: rate?.rateAmount ?? DEFAULT_CONFIG.shippingBaseAmount,
      freeShippingOnPrepaid: rate?.freePrepaid ?? true,
    };
    configCache = { at: Date.now(), value };
    return value;
  })();

  configInflight = load;
  load.then(
    () => { configInflight = null; },
    () => { configInflight = null; },
  );
  return load;
}

/** Active discount rows, cached. Filtering stays per-request — only the read is shared. */
async function loadActiveDiscounts(): Promise<DiscountRow[]> {
  if (!db) return [];
  if (discountCache && Date.now() - discountCache.at < CACHE_TTL_MS) return discountCache.value;
  if (discountInflight) return discountInflight;

  const load = (async (): Promise<DiscountRow[]> => {
    const value = await db!.select().from(schema.discounts).where(eq(schema.discounts.isActive, true));
    discountCache = { at: Date.now(), value };
    return value;
  })();

  discountInflight = load;
  load.then(
    () => { discountInflight = null; },
    () => { discountInflight = null; },
  );
  return load;
}

/** Resolve automatic + entered-code discounts against eligibility rules (Backend §11.1–11.2). */
export async function resolveDiscounts(opts: {
  subtotal: number;
  quantity: number;
  paymentMethod: PaymentMethod;
  code?: string | null;
  /** Who is buying, when known — enables the usage_limit_per_customer check. */
  customer?: RedemptionCustomer | null;
  now?: Date;
}): Promise<ResolvedDiscount[]> {
  if (!db) return [];
  const now = opts.now ?? new Date();
  const all = await loadActiveDiscounts();

  const out: ResolvedDiscount[] = [];
  for (const d of all) {
    const isAutomatic = d.method === 'automatic';
    const isMatchingCode =
      d.method === 'code' &&
      !!opts.code &&
      (d.code ?? '').toUpperCase() === opts.code.toUpperCase();
    if (!isAutomatic && !isMatchingCode) continue;
    if (d.startsAt && d.startsAt > now) continue;
    if (d.endsAt && d.endsAt < now) continue;
    if (d.prepaidOnly && opts.paymentMethod !== 'prepaid') continue;
    if (d.minSubtotalAmount != null && opts.subtotal < d.minSubtotalAmount) continue;
    if (d.minQuantity != null && opts.quantity < d.minQuantity) continue;
    // used_count comes from the cached list, so this hides an exhausted discount early but isn't
    // the gate; the conditional increment when the order commits is (lib/discount-redemptions).
    if (d.usageLimit != null && d.usedCount >= d.usageLimit) continue;
    if (d.type === 'buy_x_get_y') continue; // not modelled in MVP pricing
    // Per-customer limits need a live count, so they're read only for a discount that has one
    // and only when we know who's buying (checkout always does; a bare cart may not).
    if (d.usageLimitPerCustomer != null && (opts.customer?.customerId || opts.customer?.email)) {
      const used = await countCustomerRedemptions(db, d.id, opts.customer);
      if (used >= d.usageLimitPerCustomer) continue;
    }

    out.push({
      id: d.id,
      title: d.title,
      code: d.code,
      kind: d.type as ResolvedDiscount['kind'],
      value: d.value ?? 0,
      // "Instant 10% prepaid ≤ ₹500" — cap prepaid-only percentage discounts at ₹500 (Backend §11).
      maxAmount: d.type === 'percentage' && d.prepaidOnly ? 50000 : null,
    });
  }
  return out;
}

export interface QuoteResult extends Totals {
  config: StoreConfig;
}

/**
 * Full quote for a set of already-repriced lines. Used by the cart, checkout and order creation.
 * Each line may carry its product's GST rate (`taxRateBps`); the result's `lineTaxes` are what
 * checkout snapshots onto the order lines (docs/store-operations.md §3).
 */
export async function computeQuote(opts: {
  lines: (CartLineInput & { quantity: number })[];
  paymentMethod: PaymentMethod;
  code?: string | null;
  customer?: RedemptionCustomer | null;
}): Promise<QuoteResult> {
  const subtotal = opts.lines.reduce((s, l) => s + l.unitPriceAmount * l.quantity, 0);
  const quantity = opts.lines.reduce((s, l) => s + l.quantity, 0);
  // Discount eligibility is decided from the line totals above, not from the store config,
  // so neither read has to wait on the other.
  const [config, discounts] = await Promise.all([
    loadStoreConfig(),
    resolveDiscounts({
      subtotal,
      quantity,
      paymentMethod: opts.paymentMethod,
      code: opts.code,
      customer: opts.customer,
    }),
  ]);
  const totals = computeTotals({
    lines: opts.lines,
    paymentMethod: opts.paymentMethod,
    discounts,
    shippingBaseAmount: config.shippingBaseAmount,
    freeShippingOnPrepaid: config.freeShippingOnPrepaid,
    gstRateBps: config.gstRateBps,
    taxInclusive: config.taxInclusive,
  });
  return { ...totals, config };
}
