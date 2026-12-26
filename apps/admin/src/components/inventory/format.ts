/**
 * Formatting for the inventory screens. Money arrives in paise; calendar dates arrive as
 * YYYY-MM-DD in the store's time zone (shown as-is); timestamps are shown in IST.
 */
import type { MovementKind } from '../../lib/inventory-api';

const TZ = 'Asia/Kolkata';

/** ₹ with Indian digit grouping; paise shown only when there are any. */
export function inr(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '—';
  const rupees = paise / 100;
  const hasPaise = Math.round(paise) % 100 !== 0;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/** Whole-rupee ₹ for large totals (stock value). */
export function inrWhole(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

/** Units with Indian grouping (1,00,000). */
export function qty(n: number): string {
  return n.toLocaleString('en-IN');
}

/** Signed delta for the movement ledger: "+5", "−3" (true minus), blank for 0. */
export function signed(n: number): string {
  if (n === 0) return '';
  return n > 0 ? `+${qty(n)}` : `−${qty(Math.abs(n))}`;
}

/**
 * Rupee text from an input → paise. Empty → null; anything that is not a non-negative amount
 * with at most two decimals → NaN so the caller can show a field error.
 */
export function rupeesToPaise(text: string): number | null {
  const t = text.trim().replace(/[₹,\s]/g, '');
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return Number.NaN;
  return Math.round(Number(t) * 100);
}

/** paise → the text an input should start with ("12.5" → "12.50", 1200 → "12"). */
export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '';
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** Today's calendar date in the store's time zone, as YYYY-MM-DD. */
export function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

export function isIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/** A store calendar date (YYYY-MM-DD) as "05 Dec 2026". No time-zone shift: it is a date. */
export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return d;
  return dateFmt.format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
}

const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** A clock time and its am/pm stay on one line: the space Intl puts between them becomes a no-break space. */
export function keepMeridiem(s: string): string {
  return s.replace(/ (am|pm)\b/gi, '\u00a0$1');
}

/** An ISO timestamp in IST: "05 Dec 2026, 4:12 pm". */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : keepMeridiem(dateTimeFmt.format(d));
}

/** Days-to-expiry as words. */
export function expiryIn(days: number | null): string {
  if (days === null) return 'No expiry';
  if (days < 0) return `Expired ${qty(-days)} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return 'Expires today';
  return `${qty(days)} day${days === 1 ? '' : 's'}`;
}

/** Whole days from today (IST) to a store date; negative once past. */
export function daysUntil(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [ty, tm, td] = todayIst().split('-').map(Number);
  const a = Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1);
  const b = Date.UTC(ty ?? 0, (tm ?? 1) - 1, td ?? 1);
  return Math.round((a - b) / 86_400_000);
}

export const MOVEMENT_LABELS: Record<MovementKind, string> = {
  receive: 'Received',
  adjust: 'Adjusted',
  count: 'Counted',
  reserve: 'Reserved',
  release: 'Released',
  commit: 'Sold',
  return_restock: 'Return restocked',
  return_damaged: 'Return, not sellable',
  damage: 'Marked damaged',
  expire: 'Expired',
  write_off: 'Written off',
  transfer_out: 'Transferred out',
  transfer_in: 'Transferred in',
};

export const REASON_LABELS: Record<string, string> = {
  correction: 'Correction',
  damaged: 'Damaged',
  expired: 'Expired',
  lost: 'Lost',
  theft: 'Theft',
  found: 'Found',
  cycle_count: 'Stock count',
  recall: 'Recall',
  other: 'Other',
};

export function reasonLabel(reason: string | null): string {
  if (!reason) return '';
  return REASON_LABELS[reason] ?? reason.replace(/_/g, ' ');
}

/** "Product · Variant" for headings and pickers. */
export function variantName(productTitle: string, variantTitle: string | null | undefined): string {
  return variantTitle ? `${productTitle} · ${variantTitle}` : productTitle;
}

/** Whole number ≥ min from input text, or null. */
export function parseWhole(text: string, min: number): number | null {
  const t = text.trim();
  if (!/^-?\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) && n >= min ? n : null;
}
