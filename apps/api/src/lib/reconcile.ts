/**
 * Payment reconciliation (BRF-06): compare what the gateway says happened on one IST day with
 * what the `payments` and `refunds` tables say. Everything in this file is pure — no database,
 * no network — so every rule below is unit-tested (src/reconcile.test.ts). The job and the admin
 * route (jobs/reconcile-payments.ts) do the fetching and hand the rows in.
 *
 * Which rows are compared:
 *   - Gateway side: payments and refunds *created* inside the day's window (the gateway's list
 *     APIs filter on created_at), plus any record looked up by id because a database row in the
 *     window points at it. Looked-up records outside the window are only used to match.
 *   - Database side: payments captured inside the window and refunds created inside it, plus any
 *     row a gateway record in the window points at (by payment id, Razorpay order id or refund id).
 *
 * "Captured" on either side means captured or refunded: a fully refunded payment was still
 * captured, and its refunds are reconciled separately.
 *
 * Money is integer paise. Reports carry gateway ids, our order ids and order numbers, amounts and
 * statuses only — never customer contact details.
 */

export const DIFFERENCE_KINDS = [
  /** The gateway captured money for a payment no `payments` row knows about. */
  'missing_in_db',
  /** A `payments` row says captured, but the gateway has no such payment. */
  'missing_at_gateway',
  /** Both sides know the payment, for different amounts or currencies. */
  'amount_mismatch',
  /** Both sides know the payment, but one says captured and the other does not. */
  'status_mismatch',
  /** The gateway processed a refund no `refunds` row records (e.g. one made from its dashboard). */
  'refund_missing_in_db',
  /** A `refunds` row for an online payment that never reached the gateway. */
  'refund_missing_at_gateway',
  /** Both sides know the refund, for different amounts. */
  'refund_amount_mismatch',
  /** Both sides know the refund, but disagree on whether it went through or failed. */
  'refund_status_mismatch',
] as const;
export type DifferenceKind = (typeof DIFFERENCE_KINDS)[number];

/** A gateway payment: ids, money and status only. */
export interface GatewayPayment {
  /** Gateway payment id (pay_…). */
  id: string;
  /** Gateway order id (order_…) the payment was made against, if any. */
  orderId: string | null;
  amount: number;
  currency: string;
  /** created | authorized | captured | refunded | failed */
  status: string;
  /** Unix seconds. */
  createdAt: number;
}

export interface GatewayRefund {
  /** Gateway refund id (rfnd_…). */
  id: string;
  /** Gateway payment id the refund is against. */
  paymentId: string;
  amount: number;
  /** pending | processed | failed */
  status: string;
  /** Unix seconds. */
  createdAt: number;
}

export interface DbPayment {
  id: string;
  orderId: string;
  orderNumber: string | null;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amount: number;
  currency: string;
  /** provider_status: created | authorized | captured | failed | refunded */
  status: string;
  capturedAt: Date | null;
}

export interface DbRefund {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  providerRefundId: string | null;
  /** Gateway payment id of the payment the refund is against (via payments), if any. */
  providerPaymentId: string | null;
  amount: number;
  /** pending | processed | failed */
  status: string;
  createdAt: Date;
  /**
   * True when this refund should have gone back through the gateway: an online (prepaid) order
   * with a gateway payment. Cash-on-delivery refunds are settled outside it and are not compared.
   */
  viaGateway: boolean;
}

/** Half-open window [from, to) in unix seconds. */
export interface Window {
  from: number;
  to: number;
}

export interface Difference {
  kind: DifferenceKind;
  /** Gateway payment id. */
  paymentId: string | null;
  /** Gateway refund id. */
  refundId: string | null;
  /** Gateway order id. */
  gatewayOrderId: string | null;
  /** Our order. */
  orderId: string | null;
  orderNumber: string | null;
  gatewayAmount: number | null;
  dbAmount: number | null;
  gatewayStatus: string | null;
  dbStatus: string | null;
  /** Extra context, e.g. how a row was matched. */
  note: string | null;
}

export interface Totals {
  payments: number;
  capturedAmount: number;
  refunds: number;
  refundedAmount: number;
}

export interface ReconcileInput {
  window: Window;
  gatewayPayments: GatewayPayment[];
  gatewayRefunds: GatewayRefund[];
  dbPayments: DbPayment[];
  dbRefunds: DbRefund[];
}

export interface ReconcileResult {
  gateway: Totals;
  database: Totals;
  counts: Record<DifferenceKind, number>;
  differences: Difference[];
}

const CAPTURED = new Set(['captured', 'refunded']);
const isCaptured = (status: string) => CAPTURED.has(status);
const seconds = (d: Date) => Math.floor(d.getTime() / 1000);
const inWindow = (w: Window, unixSeconds: number) => unixSeconds >= w.from && unixSeconds < w.to;

function blank(kind: DifferenceKind): Difference {
  return {
    kind,
    paymentId: null,
    refundId: null,
    gatewayOrderId: null,
    orderId: null,
    orderNumber: null,
    gatewayAmount: null,
    dbAmount: null,
    gatewayStatus: null,
    dbStatus: null,
    note: null,
  };
}

function paymentDiff(kind: DifferenceKind, g: GatewayPayment | null, d: DbPayment | null, note: string | null = null): Difference {
  return {
    ...blank(kind),
    paymentId: g?.id ?? d?.providerPaymentId ?? null,
    gatewayOrderId: g?.orderId ?? d?.providerOrderId ?? null,
    orderId: d?.orderId ?? null,
    orderNumber: d?.orderNumber ?? null,
    gatewayAmount: g?.amount ?? null,
    dbAmount: d?.amount ?? null,
    gatewayStatus: g?.status ?? null,
    dbStatus: d?.status ?? null,
    note,
  };
}

function refundDiff(kind: DifferenceKind, g: GatewayRefund | null, d: DbRefund | null, note: string | null = null): Difference {
  return {
    ...blank(kind),
    paymentId: g?.paymentId ?? d?.providerPaymentId ?? null,
    refundId: g?.id ?? d?.providerRefundId ?? null,
    orderId: d?.orderId ?? null,
    orderNumber: d?.orderNumber ?? null,
    gatewayAmount: g?.amount ?? null,
    dbAmount: d?.amount ?? null,
    gatewayStatus: g?.status ?? null,
    dbStatus: d?.status ?? null,
    note,
  };
}

/**
 * Refund statuses disagree only when it matters: the gateway settled it (processed) and we still
 * show it pending or failed, or the gateway failed it and we show it going through. Gateway
 * 'pending' against our 'processed' is the normal few minutes after a refund is issued, not a
 * difference.
 */
function refundStatusesDisagree(gateway: string, db: string): boolean {
  if (gateway === 'processed') return db !== 'processed';
  if (gateway === 'failed') return db !== 'failed';
  return false;
}

export function reconcile(input: ReconcileInput): ReconcileResult {
  const { window: w } = input;
  const differences: Difference[] = [];

  // ---------- payments ----------
  const gatewayById = new Map(input.gatewayPayments.map((p) => [p.id, p]));
  const dbByPaymentId = new Map<string, DbPayment>();
  const dbByGatewayOrder = new Map<string, DbPayment[]>();
  for (const row of input.dbPayments) {
    if (row.providerPaymentId) dbByPaymentId.set(row.providerPaymentId, row);
    if (row.providerOrderId) {
      const list = dbByGatewayOrder.get(row.providerOrderId) ?? [];
      list.push(row);
      dbByGatewayOrder.set(row.providerOrderId, list);
    }
  }
  const matched = new Set<string>(); // db payment row ids

  const comparePayment = (g: GatewayPayment, d: DbPayment, note: string | null) => {
    if (g.amount !== d.amount || g.currency !== d.currency) {
      differences.push(paymentDiff('amount_mismatch', g, d, note));
    }
    if (isCaptured(g.status) !== isCaptured(d.status)) {
      differences.push(paymentDiff('status_mismatch', g, d, note));
    }
  };

  // Gateway → database: every payment the gateway captured that day must be ours.
  for (const g of input.gatewayPayments) {
    if (!isCaptured(g.status) || !inWindow(w, g.createdAt)) continue;
    let row = dbByPaymentId.get(g.id);
    let note: string | null = null;
    if (!row && g.orderId) {
      // The row learns its payment id only when the payment is confirmed; a lost webhook leaves
      // it null. Match on the gateway order instead — one confirmed payment per row, so a second
      // captured payment on the same order still shows up as money we have no record of.
      row = (dbByGatewayOrder.get(g.orderId) ?? []).find((r) => !r.providerPaymentId && !matched.has(r.id));
      if (row) note = 'matched on gateway order id; payment id not recorded';
    }
    if (!row || matched.has(row.id)) {
      differences.push(paymentDiff('missing_in_db', g, null));
      continue;
    }
    matched.add(row.id);
    comparePayment(g, row, note);
  }

  // Database → gateway: every payment we recorded as captured that day must exist there.
  for (const d of input.dbPayments) {
    if (matched.has(d.id) || !isCaptured(d.status) || !d.capturedAt || !inWindow(w, seconds(d.capturedAt))) continue;
    matched.add(d.id);
    const g = d.providerPaymentId ? gatewayById.get(d.providerPaymentId) : undefined;
    if (!g) {
      differences.push(
        paymentDiff('missing_at_gateway', null, d, d.providerPaymentId ? null : 'no gateway payment id recorded'),
      );
      continue;
    }
    comparePayment(g, d, null);
  }

  // ---------- refunds ----------
  const gatewayRefundById = new Map(input.gatewayRefunds.map((r) => [r.id, r]));
  const dbRefundById = new Map<string, DbRefund>();
  for (const row of input.dbRefunds) if (row.providerRefundId) dbRefundById.set(row.providerRefundId, row);
  const matchedRefunds = new Set<string>(); // db refund row ids

  const compareRefund = (g: GatewayRefund, d: DbRefund, note: string | null) => {
    if (g.amount !== d.amount) differences.push(refundDiff('refund_amount_mismatch', g, d, note));
    if (refundStatusesDisagree(g.status, d.status)) differences.push(refundDiff('refund_status_mismatch', g, d, note));
  };

  for (const g of input.gatewayRefunds) {
    if (!inWindow(w, g.createdAt)) continue;
    let row = dbRefundById.get(g.id);
    let note: string | null = null;
    if (!row) {
      // A refund whose gateway call errored is stored pending with no refund id. Claim the
      // oldest such row on the same payment for the same amount (the webhook's rule).
      row = input.dbRefunds
        .filter(
          (r) =>
            !r.providerRefundId &&
            !matchedRefunds.has(r.id) &&
            r.providerPaymentId === g.paymentId &&
            r.amount === g.amount &&
            r.status === 'pending',
        )
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
      if (row) note = 'matched on payment and amount; refund id not recorded';
    }
    if (!row || matchedRefunds.has(row.id)) {
      // A failed refund moved no money, so having no record of it is not a difference.
      if (g.status !== 'failed') differences.push(refundDiff('refund_missing_in_db', g, null));
      continue;
    }
    matchedRefunds.add(row.id);
    compareRefund(g, row, note);
  }

  for (const d of input.dbRefunds) {
    if (matchedRefunds.has(d.id) || !d.viaGateway || d.status === 'failed') continue;
    if (!inWindow(w, seconds(d.createdAt))) continue;
    matchedRefunds.add(d.id);
    const g = d.providerRefundId ? gatewayRefundById.get(d.providerRefundId) : undefined;
    if (!g) {
      differences.push(
        refundDiff('refund_missing_at_gateway', null, d, d.providerRefundId ? null : 'gateway call never succeeded'),
      );
      continue;
    }
    compareRefund(g, d, null);
  }

  // ---------- totals ----------
  const gatewayCaptured = input.gatewayPayments.filter((p) => isCaptured(p.status) && inWindow(w, p.createdAt));
  const gatewayRefunded = input.gatewayRefunds.filter((r) => r.status !== 'failed' && inWindow(w, r.createdAt));
  const dbCaptured = input.dbPayments.filter(
    (p) => isCaptured(p.status) && !!p.capturedAt && inWindow(w, seconds(p.capturedAt)),
  );
  const dbRefunded = input.dbRefunds.filter(
    (r) => r.viaGateway && r.status !== 'failed' && inWindow(w, seconds(r.createdAt)),
  );
  const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

  const counts = Object.fromEntries(DIFFERENCE_KINDS.map((k) => [k, 0])) as Record<DifferenceKind, number>;
  for (const d of differences) counts[d.kind] += 1;

  return {
    gateway: {
      payments: gatewayCaptured.length,
      capturedAmount: sum(gatewayCaptured),
      refunds: gatewayRefunded.length,
      refundedAmount: sum(gatewayRefunded),
    },
    database: {
      payments: dbCaptured.length,
      capturedAmount: sum(dbCaptured),
      refunds: dbRefunded.length,
      refundedAmount: sum(dbRefunded),
    },
    counts,
    differences,
  };
}

// ---------- report ----------

/** At most this many differences are stored; the counts always cover all of them. */
export const MAX_STORED_DIFFERENCES = 500;

export interface ReconciliationReport extends ReconcileResult {
  /** IST calendar day, YYYY-MM-DD. */
  date: string;
  /** The day's window as ISO timestamps (IST midnight to midnight). */
  from: string;
  to: string;
  generatedAt: string;
  totalDifferences: number;
  /** True when `differences` was cut to MAX_STORED_DIFFERENCES. */
  truncated: boolean;
}

export function toReport(date: string, window: Window, result: ReconcileResult, now: Date): ReconciliationReport {
  return {
    date,
    from: new Date(window.from * 1000).toISOString(),
    to: new Date(window.to * 1000).toISOString(),
    generatedAt: now.toISOString(),
    gateway: result.gateway,
    database: result.database,
    counts: result.counts,
    totalDifferences: result.differences.length,
    truncated: result.differences.length > MAX_STORED_DIFFERENCES,
    differences: result.differences.slice(0, MAX_STORED_DIFFERENCES),
  };
}

// ---------- IST calendar days ----------

const IST_OFFSET_SECONDS = 5.5 * 60 * 60;
const DAY_SECONDS = 24 * 60 * 60;
/** The nightly run for a day starts at 02:30 IST the next morning, once late webhooks have landed. */
export const RUN_AFTER_MIDNIGHT_SECONDS = 150 * 60;

export function isIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** IST midnight to midnight for a YYYY-MM-DD date, in unix seconds. */
export function istDayWindow(date: string): Window {
  const from = Date.parse(`${date}T00:00:00Z`) / 1000 - IST_OFFSET_SECONDS;
  return { from, to: from + DAY_SECONDS };
}

/** The IST calendar date of an instant. */
export function istDate(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_SECONDS * 1000).toISOString().slice(0, 10);
}

/** The date before a YYYY-MM-DD date. */
export function previousDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - DAY_SECONDS * 1000).toISOString().slice(0, 10);
}

/** When the nightly run for `date` becomes due (02:30 IST the next day), as a Date. */
export function scheduledRunAt(date: string): Date {
  return new Date((istDayWindow(date).to + RUN_AFTER_MIDNIGHT_SECONDS) * 1000);
}

/** The most recent day whose nightly run is already due at `now`. */
export function latestDueDate(now: Date): string {
  return previousDate(istDate(new Date(now.getTime() - RUN_AFTER_MIDNIGHT_SECONDS * 1000)));
}

/** Days that have fully ended in IST: anything up to and including yesterday. */
export function isCompletedIstDay(date: string, now: Date): boolean {
  return isIsoDate(date) && date < istDate(now);
}

// ---------- paging ----------

/**
 * Read a list API page by page (skip/count) until a short page. Throws past `maxPages` rather
 * than returning a silently partial list, which would read as "missing at gateway".
 */
export async function collectPages<T>(
  fetchPage: (skip: number, count: number) => Promise<T[]>,
  { pageSize = 100, maxPages = 200 }: { pageSize?: number; maxPages?: number } = {},
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const items = await fetchPage(page * pageSize, pageSize);
    out.push(...items);
    if (items.length < pageSize) return out;
  }
  throw new Error('reconciliation_too_many_pages');
}
