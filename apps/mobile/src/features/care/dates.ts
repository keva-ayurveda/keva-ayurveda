/** Booking date chips. The API wants YYYY-MM-DD in India time, today to 90 days ahead. Pure. */

export interface DayChip {
  iso: string;
  weekday: string;
  day: string;
  month: string;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The next `count` days starting today, as India sees the calendar. */
export function nextDays(count: number, now: Date = new Date()): DayChip[] {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const base = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(base + i * 86_400_000);
    return {
      iso: d.toISOString().slice(0, 10),
      weekday: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : WEEKDAYS[d.getUTCDay()]!,
      day: String(d.getUTCDate()),
      month: MONTHS[d.getUTCMonth()]!,
    };
  });
}
