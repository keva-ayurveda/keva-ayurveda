/**
 * Shared domain types, enums, pure logic, and adapter interfaces.
 * Imported by both the storefront (preview math) and the API (authoritative math)
 * so pricing/discount logic never drifts between client and server.
 */
import { computeLineTaxes, type LineTax } from './tax';

export * from './tax';
export * from './feature-flags';
export * from './admin-tabs';
export * from './validation';

export type Paise = number; // integer INR minor units — never floats
export type UUID = string;

// ---- Enums (mirror Backend §4) ----
export const ORDER_STATUS = ['open', 'completed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const PAYMENT_STATUS = [
  'pending',
  'cod_pending',
  'paid',
  'partially_refunded',
  'refunded',
  'failed',
  'voided',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];

export const FULFILLMENT_STATUS = [
  'unfulfilled',
  'partially_fulfilled',
  'fulfilled',
  'restocked',
] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUS)[number];

export const PAYMENT_METHOD = ['prepaid', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[number];

// ---- Pure logic ----
export interface CartLine {
  variantId: UUID;
  quantity: number;
  unitPriceAmount: Paise;
}

export function computeSubtotal(lines: CartLine[]): Paise {
  return lines.reduce((sum, l) => sum + l.unitPriceAmount * l.quantity, 0);
}

export function formatINR(paise: Paise): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

// ---- Adapter interfaces (implemented in apps/api) ----
export interface CreateOrderInput {
  amount: Paise;
  currency: 'INR';
  receipt: string;
  notes?: Record<string, string>;
}

export interface PaymentGateway {
  createOrder(input: CreateOrderInput): Promise<{ providerOrderId: string }>;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
  refund(paymentId: string, amount: Paise): Promise<{ providerRefundId: string }>;
}

export interface NotificationInput {
  to: string;
  template: string;
  data: Record<string, unknown>;
}

export interface Notifier {
  email(input: NotificationInput): Promise<void>;
  sms(input: NotificationInput): Promise<void>;
  whatsapp(input: NotificationInput): Promise<void>;
}

export interface ShippingProvider {
  createShipment(orderId: UUID): Promise<{ awb: string; trackingUrl: string }>;
}

export interface FlagProvider {
  getBool(key: string, fallback: boolean): Promise<boolean>;
  getString(key: string, fallback: string): Promise<string>;
}

// ---- Cart / checkout DTOs (shared by storefront preview + API authoritative math) ----
export interface CartLineInput {
  unitPriceAmount: Paise;
  quantity: number;
  /** The product's GST rate in basis points; null or absent uses the store rate. */
  taxRateBps?: number | null;
}

/** A discount already resolved against the DB & eligibility rules (Backend §11). */
export type DiscountKind = 'percentage' | 'fixed_amount' | 'free_shipping';
export interface ResolvedDiscount {
  id: UUID;
  title: string;
  code: string | null;
  kind: DiscountKind;
  /** basis points for `percentage` (1000 = 10%); paise for `fixed_amount`; ignored for `free_shipping`. */
  value: number;
  /** optional cap on the computed discount (paise) — e.g. "10% prepaid ≤ ₹500". */
  maxAmount?: Paise | null;
}

export interface TotalsInput {
  lines: CartLineInput[];
  paymentMethod: PaymentMethod;
  discounts: ResolvedDiscount[];
  /** flat shipping charge before waivers (paise). */
  shippingBaseAmount: Paise;
  /** waive shipping when method === 'prepaid'. */
  freeShippingOnPrepaid: boolean;
  /** Store-wide GST in basis points (500 = 5%), for lines whose product has no rate of its own. */
  gstRateBps: number;
  /**
   * Prices include GST (default): the tax is only broken out of the total. When false, prices
   * exclude it and the line taxes are added to the total.
   */
  taxInclusive?: boolean;
}

export interface AppliedDiscount {
  id: UUID;
  title: string;
  code: string | null;
  amount: Paise;
}

export interface Totals {
  subtotalAmount: Paise;
  discountAmount: Paise;
  shippingAmount: Paise;
  /** GST in totalAmount: the sum of `lineTaxes` (contained in it when inclusive, added when exclusive). */
  taxAmount: Paise;
  totalAmount: Paise;
  /** amount to collect on delivery (= total for COD, else 0). */
  codAmount: Paise;
  appliedDiscounts: AppliedDiscount[];
  freeShipping: boolean;
  /** Per-line rate, discount share and tax, in the order of `lines` (see ./tax.ts). */
  lineTaxes: LineTax[];
}

/**
 * The single server-authoritative total computation (Backend §9). The storefront calls this
 * for previews and the API calls it for the charged amount, so cart estimate === charged amount.
 * Order: subtotal → discounts → shipping (free-prepaid) → GST breakout → total.
 */
export function computeTotals(input: TotalsInput): Totals {
  const subtotalAmount = input.lines.reduce((s, l) => s + l.unitPriceAmount * l.quantity, 0);

  // Discounts: waive shipping on any free_shipping discount; for monetary discounts pick the
  // single best value for the customer (Backend §11.3 conflict resolution).
  let freeShipping = false;
  let best: AppliedDiscount | null = null;
  for (const d of input.discounts) {
    if (d.kind === 'free_shipping') {
      freeShipping = true;
      continue;
    }
    let amount =
      d.kind === 'percentage' ? Math.round((subtotalAmount * d.value) / 10000) : d.value;
    amount = Math.min(amount, subtotalAmount);
    if (d.maxAmount != null) amount = Math.min(amount, d.maxAmount);
    if (amount > 0 && (!best || amount > best.amount)) {
      best = { id: d.id, title: d.title, code: d.code, amount };
    }
  }

  const appliedDiscounts = best ? [best] : [];
  const discountAmount = best ? best.amount : 0;

  if (input.paymentMethod === 'prepaid' && input.freeShippingOnPrepaid) freeShipping = true;
  const shippingAmount = freeShipping ? 0 : input.shippingBaseAmount;

  const inclusive = input.taxInclusive ?? true;
  const tax = computeLineTaxes({
    lines: input.lines.map((l) => ({ amount: l.unitPriceAmount * l.quantity, taxRateBps: l.taxRateBps })),
    discountAmount,
    shippingAmount,
    defaultRateBps: input.gstRateBps,
    inclusive,
  });
  const taxAmount = tax.taxAmount;
  const totalAmount = subtotalAmount - discountAmount + shippingAmount + (inclusive ? 0 : taxAmount);
  const codAmount = input.paymentMethod === 'cod' ? totalAmount : 0;

  return {
    subtotalAmount,
    discountAmount,
    shippingAmount,
    taxAmount,
    totalAmount,
    codAmount,
    appliedDiscounts,
    freeShipping,
    lineTaxes: tax.lines,
  };
}

/** Format a sequential number as an order number, e.g. 1001 → "ORD-1001" (Backend §4.5). The prefix is per store. */
export function formatOrderNumber(seq: number, prefix = 'ORD'): string {
  return `${prefix}-${seq}`;
}

// ---- Indian states & UTs ----
// Shared so the checkout <select> options and the carrier's state normalisation can't drift:
// a PIN lookup that resolves to a name not in this list would autofill an invalid option.
export const IN_STATES = [
  'Andaman & Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra & Nagar Haveli and Daman & Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;
export type INState = (typeof IN_STATES)[number];

/**
 * Delhivery's pin-codes API answers with two-letter codes ("OR"), not names. Several states have
 * more than one code in circulation (OR/OD, CG/CT, UK/UA/UT) — accept every variant we've seen.
 */
const STATE_BY_CODE: Record<string, INState> = {
  AN: 'Andaman & Nicobar Islands',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CH: 'Chandigarh',
  CG: 'Chhattisgarh',
  CT: 'Chhattisgarh',
  DD: 'Dadra & Nagar Haveli and Daman & Diu',
  DH: 'Dadra & Nagar Haveli and Daman & Diu',
  DN: 'Dadra & Nagar Haveli and Daman & Diu',
  DNH: 'Dadra & Nagar Haveli and Daman & Diu',
  DL: 'Delhi',
  ND: 'Delhi',
  GA: 'Goa',
  GJ: 'Gujarat',
  HR: 'Haryana',
  HP: 'Himachal Pradesh',
  JK: 'Jammu & Kashmir',
  JH: 'Jharkhand',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LH: 'Ladakh',
  LD: 'Lakshadweep',
  MP: 'Madhya Pradesh',
  MH: 'Maharashtra',
  MN: 'Manipur',
  ML: 'Meghalaya',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  OR: 'Odisha',
  // Delhivery answers "PU" here; PY/PD are the ISO/GST spellings, kept as a safety net.
  PU: 'Puducherry',
  PY: 'Puducherry',
  PD: 'Puducherry',
  PB: 'Punjab',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TN: 'Tamil Nadu',
  TG: 'Telangana',
  TS: 'Telangana',
  TR: 'Tripura',
  UP: 'Uttar Pradesh',
  UA: 'Uttarakhand',
  UK: 'Uttarakhand',
  UT: 'Uttarakhand',
  WB: 'West Bengal',
};

/** Case/punctuation-insensitive key: "Jammu & Kashmir" and "JAMMU AND KASHMIR" fold to one string. */
function foldStateName(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
}

const STATE_BY_NAME = new Map<string, INState>(IN_STATES.map((s) => [foldStateName(s), s]));

/** Pre-rename and misspelt names still returned by carriers and India Post. */
const STATE_NAME_ALIASES: Record<string, INState> = {
  'andaman and nicobar': 'Andaman & Nicobar Islands',
  'andaman and nicobar island': 'Andaman & Nicobar Islands',
  'dadra and nagar haveli': 'Dadra & Nagar Haveli and Daman & Diu',
  'daman and diu': 'Dadra & Nagar Haveli and Daman & Diu',
  'nct of delhi': 'Delhi',
  'new delhi': 'Delhi',
  orissa: 'Odisha',
  pondicherry: 'Puducherry',
  telengana: 'Telangana',
  uttaranchal: 'Uttarakhand',
};

/**
 * Resolve a carrier's state code or loosely-spelt state name to the canonical name used in
 * `IN_STATES`. Returns null when unrecognisable, so callers can leave the field to the customer
 * rather than prefill something the form would reject.
 */
export function normalizeINState(input: string | null | undefined): INState | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;
  // 2–3 letters is always a code, never a name — no Indian state name is that short.
  if (/^[A-Za-z]{2,3}$/.test(raw)) return STATE_BY_CODE[raw.toUpperCase()] ?? null;
  const folded = foldStateName(raw);
  return STATE_BY_NAME.get(folded) ?? STATE_NAME_ALIASES[folded] ?? null;
}

/** Carriers shout place names ("BHUBANESWAR") — soften before showing them to a customer. */
export function titleCasePlace(s: string): string {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}


// ---- Catalogue profiles (industry vocabulary for the product editor) ----
export * from './catalog-profile';
export { PROFILES, resolveCatalogProfile } from './catalog-profiles';
