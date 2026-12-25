/**
 * Sales and stock dashboard data (ADM-07): the `GET /v1/admin/reports/summary` contract from
 * docs/store-operations.md §5, its query hook, and the IST date presets the dashboard offers.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from './api';

/** Money is integer paise; dates are `YYYY-MM-DD` in the store time zone (Asia/Kolkata). */
export interface ReportSummary {
  range: { from: string; to: string };
  sales: {
    /** Orders that count as sales, as charged (before refunds). */
    grossAmount: number;
    refundedAmount: number;
    netAmount: number;
    orders: number;
    units: number;
    aovAmount: number;
    taxAmount: number;
    discountAmount: number;
    shippingAmount: number;
    codOrders: number;
    prepaidOrders: number;
  };
  /** The same-length period immediately before `range`. */
  previous: { netAmount: number; orders: number; aovAmount: number };
  /** Every day in range, zero-filled. */
  daily: Array<{ date: string; netAmount: number; orders: number }>;
  /** Up to 10. */
  topProducts: Array<{ productId: string; title: string; units: number; netAmount: number }>;
  funnel: { cartsCreated: number; checkoutsStarted: number; ordersPaid: number };
  operations: { toFulfil: number; returnsOpen: number; prescriptionsPending: number };
  stock: { valueAmount: number; lowStock: number; outOfStock: number; expiringSoon: number; expired: number };
  /** Only for a store that takes bookings (the `appointments` or `whatsapp_bot` flag on); otherwise null. */
  appointments: ReportAppointments | null;
}

/** Bookings, enquiries and call-backs: the period's requests by created date, with their current status. */
export interface ReportAppointments {
  requests: number;
  /** Requests in the same-length period before. */
  previousRequests: number;
  byKind: { appointment: number; enquiry: number; callback: number };
  bySource: { website: number; chatbot: number; whatsapp: number };
  /** Current status of this period's requests. */
  outcomes: { new: number; confirmed: number; completed: number; noShow: number; cancelled: number };
  /** First staff action on this period's requests: how many were acted on, how many within a day, the median wait. */
  response: { actioned: number; within24h: number; medianHours: number | null };
  /** "How did you hear about us", top answers. */
  heardFrom: Array<{ answer: string; count: number }>;
  /** Requests nobody has answered yet, as of now. */
  waiting: { count: number; oldestHours: number | null };
  /** Confirmed visits in the next 7 days, as of now; `location` is '' when none was chosen. */
  upcoming: { total: number; byLocation: Array<{ location: string; count: number }> };
}

export function useReportSummary(from: string, to: string) {
  return useQuery({
    queryKey: ['reports', 'summary', from, to],
    queryFn: () =>
      api.get<ReportSummary>(
        `/v1/admin/reports/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    // A new range keeps the last figures on screen (dimmed) until the new ones land, so
    // switching presets never drops the page back to skeletons.
    placeholderData: keepPreviousData,
    enabled: !!from && !!to,
  });
}

// ---------- IST calendar days ----------

/** Longest range the API accepts, in days. */
export const MAX_REPORT_DAYS = 366;
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in the store time zone (IST, UTC+05:30, no daylight saving). */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both included. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

export type RangePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

export const RANGE_PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: 'month', label: 'This month' },
  { id: 'custom', label: 'Custom' },
];

/** The from/to a preset stands for today (custom has no fixed range of its own). */
export function presetRange(preset: Exclude<RangePreset, 'custom'>, today: string = istToday()) {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case '7d':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case '30d':
    default:
      return { from: addDays(today, -29), to: today };
  }
}

/** "5 Dec" or, when `withYear`, "5 Dec 2026", read as a calendar day (no time zone shift). */
export function formatDay(date: string, withYear = false): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

/** "1 – 30 Nov 2026", "28 Nov – 4 Dec 2026", "5 Dec 2026". */
export function formatRange(from: string, to: string): string {
  if (from === to) return formatDay(from, true);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${formatDay(from, !sameYear)} – ${formatDay(to, true)}`;
}
