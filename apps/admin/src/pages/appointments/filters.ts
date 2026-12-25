// appointments (Keva-owned module, see APPOINTMENTS.md)
import branchData from '../../../../../brand/branches.json';

/**
 * The Appointments page's Location and Date filters.
 *
 * Locations come from brand/branches.json, the one list of Keva branches the website, the forms and the mobile
 * app also read. Stored locations are free text from several sources ("JP Nagar", "Bangalore - JP Nagar",
 * older spellings), so a branch is filtered by its short name and any other spellings (`aka`), each matched
 * anywhere in the stored text (the API's `location` parameter).
 */

type BranchRow = { id: string; short: string; name: string; aka?: string[] };

export type LocationOption = { id: string; label: string; terms: string[] };

/** "Online Consultation" is how the website and the chat store an online booking. */
const ONLINE: LocationOption = { id: 'online', label: 'Online consultation', terms: ['Online'] };

export const LOCATION_OPTIONS: LocationOption[] = [
  ...(branchData.branches as BranchRow[]).map((b) => ({
    id: b.id,
    // The short name staff use ("Whitefield", "Nagpur"); "BTM" and "HSR" read better in full.
    label: b.short.length <= 3 ? b.name : b.short,
    // The full name too when it is spelt differently ("Nagarabhavi" beside "Nagarbhavi").
    terms: [...new Set([b.short, ...(b.aka ?? []), ...(b.name.includes(b.short) ? [] : [b.name])])],
  })),
  ONLINE,
];

/** The API's `location` value for a branch id from the URL, or '' when it is not one of ours. */
export function locationParam(id: string): string {
  return LOCATION_OPTIONS.find((o) => o.id === id)?.terms.join(',') ?? '';
}

// ---- Date ----

export const DATE_PRESETS = [
  { key: '', label: 'Any date' },
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'next7', label: 'Next 7 days' },
  { key: 'last7', label: 'Last 7 days' },
  { key: 'custom', label: 'Choose dates…' },
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number]['key'];

export const isDatePreset = (v: string): v is DatePreset => DATE_PRESETS.some((p) => p.key === v);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (v: string) => ISO_DATE.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime());

/** Today's date in India (the store's calendar), as YYYY-MM-DD, moved by `days`. */
export function istDay(days = 0, now = Date.now()): string {
  return new Date(now + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The from/to range a preset stands for, in India dates. `custom` uses the dates chosen in the page.
 * The API filters the day each row shows: the confirmed day, else the preferred day.
 */
export function dateRange(preset: DatePreset, custom: { from: string; to: string }, now = Date.now()): { from?: string; to?: string } {
  switch (preset) {
    case 'today':
      return { from: istDay(0, now), to: istDay(0, now) };
    case 'tomorrow':
      return { from: istDay(1, now), to: istDay(1, now) };
    case 'next7':
      return { from: istDay(0, now), to: istDay(6, now) };
    case 'last7':
      return { from: istDay(-6, now), to: istDay(0, now) };
    case 'custom': {
      const from = isIsoDate(custom.from) ? custom.from : undefined;
      const to = isIsoDate(custom.to) ? custom.to : undefined;
      // Picked the wrong way round: read it the right way round.
      if (from && to && from > to) return { from: to, to: from };
      return { from, to };
    }
    default:
      return {};
  }
}
