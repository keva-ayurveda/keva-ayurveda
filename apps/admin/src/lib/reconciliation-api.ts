/**
 * Payment reconciliation (BRF-06): the `GET /v1/admin/reconciliation?date=` and
 * `POST /v1/admin/reconciliation/run` contract (docs/store-operations.md §6), its hooks, and the
 * wording for each difference type. Mirrors apps/api/src/lib/reconcile.ts.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export const DIFFERENCE_KINDS = [
  'missing_in_db',
  'missing_at_gateway',
  'amount_mismatch',
  'status_mismatch',
  'refund_missing_in_db',
  'refund_missing_at_gateway',
  'refund_amount_mismatch',
  'refund_status_mismatch',
] as const;
export type DifferenceKind = (typeof DIFFERENCE_KINDS)[number];

/** Money is integer paise. Gateway ids (pay_…, rfnd_…, order_…) and our order, nothing personal. */
export interface ReconciliationDifference {
  kind: DifferenceKind;
  paymentId: string | null;
  refundId: string | null;
  gatewayOrderId: string | null;
  orderId: string | null;
  orderNumber: string | null;
  gatewayAmount: number | null;
  dbAmount: number | null;
  gatewayStatus: string | null;
  dbStatus: string | null;
  note: string | null;
}

export interface ReconciliationTotals {
  payments: number;
  capturedAmount: number;
  refunds: number;
  refundedAmount: number;
}

export interface ReconciliationReport {
  date: string;
  from: string;
  to: string;
  generatedAt: string;
  gateway: ReconciliationTotals;
  database: ReconciliationTotals;
  counts: Record<DifferenceKind, number>;
  totalDifferences: number;
  truncated: boolean;
  differences: ReconciliationDifference[];
}

export interface ReconciliationResponse {
  date: string;
  /** False when the payment gateway is not set up; `report` is then null unless one was stored. */
  configured: boolean;
  report: ReconciliationReport | null;
}

export const DIFFERENCE_LABELS: Record<DifferenceKind, { label: string; help: string }> = {
  missing_in_db: {
    label: 'Payment not in store',
    help: 'The gateway captured this payment, but no order payment records it.',
  },
  missing_at_gateway: {
    label: 'Payment not at gateway',
    help: 'The store shows this payment as captured, but the gateway has no such payment.',
  },
  amount_mismatch: {
    label: 'Payment amount differs',
    help: 'Both sides have the payment, for different amounts.',
  },
  status_mismatch: {
    label: 'Payment status differs',
    help: 'One side says the money was captured and the other does not, e.g. a paid order still pending.',
  },
  refund_missing_in_db: {
    label: 'Refund not in store',
    help: 'The gateway made this refund (for example from its dashboard), but the store has no record of it.',
  },
  refund_missing_at_gateway: {
    label: 'Refund not at gateway',
    help: 'The store recorded an online refund that never reached the gateway, so the customer has not been paid back.',
  },
  refund_amount_mismatch: {
    label: 'Refund amount differs',
    help: 'Both sides have the refund, for different amounts.',
  },
  refund_status_mismatch: {
    label: 'Refund status differs',
    help: 'The gateway settled or failed this refund, and the store shows otherwise.',
  },
};

/** Yesterday's date in the store time zone (IST, UTC+05:30) — the latest day that can be reconciled. */
export function yesterdayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000 - 86_400_000).toISOString().slice(0, 10);
}

const key = (date: string) => ['reconciliation', date] as const;

/** The stored report for a day; the server runs one when none is stored yet. */
export function useReconciliation(date: string) {
  return useQuery({
    queryKey: key(date),
    queryFn: () => api.get<ReconciliationResponse>(`/v1/admin/reconciliation?date=${encodeURIComponent(date)}`),
    enabled: !!date,
    // A conflict (another run in progress) or a gateway error should be shown, not retried.
    retry: false,
  });
}

/** Run the day again now, replacing the stored report. */
export function useRunReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (date: string) => api.post<ReconciliationResponse>('/v1/admin/reconciliation/run', { date }),
    onSuccess: (data) => qc.setQueryData(key(data.date), data),
  });
}

/** api.ts throws `Error("<status>: {json}")`; map the error code to something readable. */
export function reconciliationErrorMessage(e: unknown): string {
  const match = /^(\d+):\s*(\{.*\})$/s.exec(e instanceof Error ? e.message : String(e));
  let code: string | null = null;
  try {
    code = match?.[2] ? ((JSON.parse(match[2]) as { error?: string }).error ?? null) : null;
  } catch {
    code = null;
  }
  const messages: Record<string, string> = {
    reconciliation_running: 'A reconciliation is already running. Try again in a minute.',
    gateway_error: 'The payment gateway could not be reached. Try again shortly.',
    gateway_not_configured: 'The payment gateway is not configured.',
    invalid_date: 'Pick a day up to yesterday, within the last year.',
    forbidden: 'Your role cannot view payment reconciliation.',
  };
  const known = code ? messages[code] : undefined;
  if (known) return known;
  if (match?.[1] === '403') return messages.forbidden!;
  return code ?? 'Could not load the reconciliation.';
}
