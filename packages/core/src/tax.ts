/**
 * Per-line GST (docs/store-operations.md §3). Pure integer-paise arithmetic, shared by the API's
 * authoritative quote and anything that previews it, so the two can never disagree.
 *
 * Rules:
 * - Each line is taxed at its product's rate (`taxRateBps`), or the store rate when it has none.
 * - The order discount is split across lines in proportion to their value (largest remainder),
 *   so the line shares add up to the order discount exactly.
 * - Shipping, when charged, is ancillary to the goods (a composite supply), so it is split across
 *   lines the same way, by their discounted value, and taxed at each line's rate.
 * - Tax is rounded per line, half up, to the paisa. The order's tax is the sum of its lines.
 * - Inclusive prices contain the tax (`amount × r / (10000 + r)`); exclusive prices have it
 *   added on top (`amount × r / 10000`).
 */

export interface TaxLineInput {
  /** Line value before discount: unit price × quantity, in paise. */
  amount: number;
  /** The product's GST rate in basis points; null or undefined uses the store rate. */
  taxRateBps?: number | null;
}

export interface LineTax {
  /** Rate the line was taxed at (the product's, or the store rate). */
  taxRateBps: number;
  /** This line's share of the order discount. */
  discountAmount: number;
  /** This line's share of the shipping charge. */
  shippingAmount: number;
  /** Value the tax is levied on, excluding the tax itself. */
  taxableAmount: number;
  /** GST contained in (inclusive) or added to (exclusive) this line. */
  taxAmount: number;
}

export interface LineTaxResult {
  lines: LineTax[];
  /** Sum of the line taxes. */
  taxAmount: number;
}

function assertPaise(name: string, n: number): void {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`${name} must be a non-negative integer, got ${n}`);
}

/** n / d rounded half up, for n ≥ 0 and d > 0 (exact while 2n + d stays a safe integer). */
function roundHalfUp(n: number, d: number): number {
  return Math.floor((2 * n + d) / (2 * d));
}

/**
 * Split `total` paise across `weights` in proportion, in whole paise, so the shares sum to
 * `total` exactly. Each share starts at its floor; the paise left over go one each to the
 * largest remainders (ties to the earlier line). All-zero weights split evenly.
 *
 * BigInt keeps `total × weight` exact for any order size.
 */
export function allocateProportionally(total: number, weights: number[]): number[] {
  assertPaise('total', total);
  weights.forEach((w, i) => assertPaise(`weights[${i}]`, w));
  if (!weights.length) return [];
  const ws = weights.some((w) => w > 0) ? weights.map(BigInt) : weights.map(() => 1n);
  const sum = ws.reduce((a, b) => a + b, 0n);
  const t = BigInt(total);

  const shares = ws.map((w) => (t * w) / sum);
  const remainders = ws.map((w) => (t * w) % sum);
  let left = Number(t - shares.reduce((a, b) => a + b, 0n));
  const order = ws
    .map((_, i) => i)
    .sort((a, b) => (remainders[b]! > remainders[a]! ? 1 : remainders[b]! < remainders[a]! ? -1 : a - b));
  for (const i of order) {
    if (left <= 0) break;
    shares[i] = shares[i]! + 1n;
    left--;
  }
  return shares.map(Number);
}

/** GST contained in a tax-inclusive amount, rounded half up to the paisa. */
export function inclusiveTax(amount: number, rateBps: number): number {
  assertPaise('amount', amount);
  assertPaise('rateBps', rateBps);
  return rateBps === 0 ? 0 : roundHalfUp(amount * rateBps, 10000 + rateBps);
}

/** GST added on top of a tax-exclusive amount, rounded half up to the paisa. */
export function exclusiveTax(amount: number, rateBps: number): number {
  assertPaise('amount', amount);
  assertPaise('rateBps', rateBps);
  return rateBps === 0 ? 0 : roundHalfUp(amount * rateBps, 10000);
}

/** Tax every line of an order, after its share of the discount and shipping (rules above). */
export function computeLineTaxes(input: {
  lines: TaxLineInput[];
  discountAmount: number;
  shippingAmount: number;
  /** Store-wide rate, used by lines without their own. */
  defaultRateBps: number;
  inclusive: boolean;
}): LineTaxResult {
  const gross = input.lines.map((l) => l.amount);
  const subtotal = gross.reduce((s, a) => s + a, 0);
  if (input.discountAmount > subtotal) {
    throw new RangeError(`discount ${input.discountAmount} exceeds the line total ${subtotal}`);
  }
  const discounts = allocateProportionally(input.discountAmount, gross);
  const nets = gross.map((a, i) => a - discounts[i]!);
  const shipping = allocateProportionally(input.shippingAmount, nets);

  const lines = input.lines.map((l, i): LineTax => {
    const taxRateBps = l.taxRateBps ?? input.defaultRateBps;
    const base = nets[i]! + shipping[i]!;
    const taxAmount = input.inclusive ? inclusiveTax(base, taxRateBps) : exclusiveTax(base, taxRateBps);
    return {
      taxRateBps,
      discountAmount: discounts[i]!,
      shippingAmount: shipping[i]!,
      taxableAmount: input.inclusive ? base - taxAmount : base,
      taxAmount,
    };
  });
  return { lines, taxAmount: lines.reduce((s, l) => s + l.taxAmount, 0) };
}

/**
 * Whether an order's GST was added on top of its prices (the store charged tax-exclusive) rather
 * than contained in them. Read from the totals checkout stored on the order, which computeTotals
 * builds as subtotal − discount + shipping, plus the tax when exclusive, so no copy of the store
 * setting is needed. With no tax the two read the same and this answers false.
 */
export function taxAddedToTotal(order: {
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
}): boolean {
  return (
    order.taxAmount > 0 &&
    order.totalAmount === order.subtotalAmount - order.discountAmount + order.shippingAmount + order.taxAmount
  );
}
