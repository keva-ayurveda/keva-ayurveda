import { cacheLife, cacheTag } from "next/cache";
import { swarnabindu } from "@/content/swarnabindu";
import { API_URL } from "@/lib/store";

/*
 * The year's Swarnabindu Prashana dates and poster. Edited in the admin (Content > Swarnabindu; Keva-owned, see
 * SWARNABINDU.md) and read from GET /v1/swarnabindu. Until they are saved there, or if the API cannot be reached,
 * the dates and poster built into the site (content/swarnabindu.ts) show, so the table is never empty.
 *
 * Cached like the policy pages: a change made in the admin shows within about 10 minutes.
 */

export type SwarnabinduRow = { month: string; date: string; day: string };
export type SwarnabinduPoster = { src: string; alt: string; width: number; height: number };
export type SwarnabinduDates = { year: number; rows: SwarnabinduRow[]; poster: SwarnabinduPoster };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A date (YYYY-MM-DD) as the table shows it: month, two-digit day of the month, weekday. */
export function swarnabinduRow(iso: string): SwarnabinduRow {
  const d = new Date(`${iso}T00:00:00Z`);
  return { month: MONTHS[d.getUTCMonth()] ?? "", date: iso.slice(8, 10), day: DAYS[d.getUTCDay()] ?? "" };
}

/** Real dates only, in calendar order, without repeats. */
function cleanDates(dates: readonly unknown[]): string[] {
  const ok = dates.filter(
    (d): d is string => typeof d === "string" && ISO.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d,
  );
  return [...new Set(ok)].sort();
}

/** Builds what the page shows from a list of dates and a poster. */
export function toSwarnabinduDates(dates: readonly unknown[], poster: SwarnabinduPoster): SwarnabinduDates | null {
  const clean = cleanDates(dates);
  if (!clean[0]) return null;
  return { year: Number(clean[0].slice(0, 4)), rows: clean.map(swarnabinduRow), poster };
}

const builtIn = (): SwarnabinduDates => toSwarnabinduDates(swarnabindu.dates.builtIn, swarnabindu.dates.poster)!;

type ApiPoster = { url?: unknown; alt?: unknown; width?: unknown; height?: unknown } | null | undefined;

function readPoster(p: ApiPoster): SwarnabinduPoster | null {
  if (!p || typeof p.url !== "string" || typeof p.alt !== "string") return null;
  if (typeof p.width !== "number" || typeof p.height !== "number") return null;
  return { src: p.url, alt: p.alt, width: p.width, height: p.height };
}

export async function getSwarnabinduDates(): Promise<SwarnabinduDates> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86400 });
  cacheTag("swarnabindu");
  if (!API_URL) return builtIn();
  try {
    const res = await fetch(`${API_URL}/v1/swarnabindu`, { headers: { accept: "application/json" } });
    if (!res.ok) return builtIn();
    const body = (await res.json()) as { dates?: unknown; poster?: ApiPoster };
    if (!Array.isArray(body.dates)) return builtIn();
    // A year saved without a poster keeps the built-in poster.
    return toSwarnabinduDates(body.dates, readPoster(body.poster) ?? swarnabindu.dates.poster) ?? builtIn();
  } catch {
    return builtIn();
  }
}
