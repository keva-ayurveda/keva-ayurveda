/**
 * Pure date and arithmetic helpers for the reports dashboard (ADM-07, docs/store-operations.md §5).
 * No database, no clock of its own: callers pass `now`, so every rule here is unit-tested
 * (src/reports.test.ts).
 *
 * Reports count calendar days in the store time zone, Asia/Kolkata. India has no daylight
 * saving, so IST is a fixed UTC+05:30 and a day is always exactly 24 hours: a `YYYY-MM-DD` day
 * runs from `<day>T00:00:00+05:30` (inclusive) to the next day's midnight (exclusive).
 */

/** The store time zone, as Postgres names it. */
export const REPORT_TIME_ZONE = 'Asia/Kolkata';
/** IST offset from UTC, in minutes. */
export const IST_OFFSET_MINUTES = 330;
/** Range used when the request names none: the last 30 IST days, today included. */
export const DEFAULT_REPORT_DAYS = 30;
/** Longest range a report may cover, in days (inclusive of both ends). */
export const MAX_REPORT_DAYS = 366;

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written `YYYY-MM-DD` (rejects 2026-02-30, 2026-13-01). */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** Days since the Unix epoch for a `YYYY-MM-DD` date (calendar arithmetic, no time zone). */
function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** `date` moved by `days` calendar days (negative moves back). */
export function addDays(date: string, days: number): string {
  return fromDayNumber(dayNumber(date) + days);
}

/** Number of days from `from` to `to`, both included (1 when they are the same day). */
export function daysInclusive(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from) + 1;
}

/** The IST calendar day an instant falls on. */
export function istDateOf(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MINUTES * 60 * 1000).toISOString().slice(0, 10);
}

/** The instant an IST calendar day starts (00:00 IST, i.e. 18:30 UTC the day before). */
export function istDayStart(date: string): Date {
  return new Date(dayNumber(date) * DAY_MS - IST_OFFSET_MINUTES * 60 * 1000);
}

/** Every day from `from` to `to`, both included, in order. */
export function listDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let n = dayNumber(from), end = dayNumber(to); n <= end; n++) out.push(fromDayNumber(n));
  return out;
}

export interface Period {
  from: string;
  to: string;
  days: number;
  /** First instant of `from` (IST), inclusive. */
  start: Date;
  /** First instant of the day after `to` (IST), exclusive. */
  end: Date;
}

function period(from: string, to: string): Period {
  return { from, to, days: daysInclusive(from, to), start: istDayStart(from), end: istDayStart(addDays(to, 1)) };
}

/** The period of the same length that ends the day before `from`. */
export function previousPeriod(from: string, to: string): Period {
  const days = daysInclusive(from, to);
  return period(addDays(from, -days), addDays(from, -1));
}

export interface ReportRange extends Period {
  previous: Period;
}

export type RangeResult =
  | { ok: true; range: ReportRange }
  | { ok: false; error: 'range_inverted' | 'range_too_long'; maxDays: number };

/**
 * Resolve the `?from=&to=` of a report request. Both are optional, already-validated
 * `YYYY-MM-DD` strings. Neither: the last 30 days to today (IST). Only `from`: through today.
 * Only `to`: the 30 days ending then. A range may end in the future (those days are zero);
 * it may not run backwards or cover more than 366 days.
 */
export function resolveReportRange(input: { from?: string; to?: string }, now: Date): RangeResult {
  const today = istDateOf(now);
  const to = input.to ?? today;
  const from = input.from ?? addDays(to, -(DEFAULT_REPORT_DAYS - 1));
  if (dayNumber(from) > dayNumber(to)) return { ok: false, error: 'range_inverted', maxDays: MAX_REPORT_DAYS };
  if (daysInclusive(from, to) > MAX_REPORT_DAYS) {
    return { ok: false, error: 'range_too_long', maxDays: MAX_REPORT_DAYS };
  }
  return { ok: true, range: { ...period(from, to), previous: previousPeriod(from, to) } };
}

export interface DailyPoint {
  date: string;
  netAmount: number;
  orders: number;
}

/**
 * One point per day in `days`, in that order, taking figures from `rows` and zero for any day
 * the rows lack. Rows for days outside `days` are ignored.
 */
export function zeroFillDaily(days: string[], rows: Iterable<DailyPoint>): DailyPoint[] {
  const byDay = new Map<string, DailyPoint>();
  for (const r of rows) byDay.set(r.date, r);
  return days.map((date) => {
    const r = byDay.get(date);
    return { date, netAmount: r?.netAmount ?? 0, orders: r?.orders ?? 0 };
  });
}

/** Average order value in whole paise: amount ÷ orders, rounded half up; 0 with no orders. */
export function averageOrderValue(amount: number, orders: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(orders) || orders <= 0) return 0;
  return Math.round(amount / orders);
}

/** A count or sum as Postgres returns it (bigint/numeric arrive as strings), as a JS number. */
export function toNumber(value: unknown): number {
  if (value == null) return 0;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Hours as Postgres returns them (an `extract(epoch …) / 3600` double, often as a string), to two
 * decimals (a hundredth of an hour is 36 s, enough to show a reply made in minutes). Null when there
 * was nothing to measure: "no request answered yet" is not "answered in 0 h".
 */
export function nullableHours(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
