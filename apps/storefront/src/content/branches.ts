import type { Clinic, MapLink } from "@/types";
import { ONLINE_LOCATION } from "./consultation";
import data from "../../../../brand/branches.json";

/*
 * Keva Ayurveda's branches, for the website. The list itself is brand/branches.json, which the mobile app reads too:
 * add, rename or remove a branch there and it changes in the booking form, the enquiry pop-up, the footer, the
 * Contact us page (cards and search-engine data), each branch's own page (/locations/<slug>), the sitemap, the home
 * page FAQ, the Spotlight growth tree and the app's Care tab.
 *
 * The WhatsApp and website chat menu (brand/whatsapp/flow.json) keeps its own centre lists, since WhatsApp allows
 * ten rows a list; a test (lib/consultation.test.ts) fails when a bookable branch is missing from them.
 */

export type BranchGroupId = "karnataka" | "other-states" | "network";

export interface Branch {
  /** Anchor id on the Contact us page, e.g. /contact-us#hsr-layout. Part of a public address: do not rename. */
  id: string;
  /**
   * The branch's own page, /locations/<slug>. The addresses are the ones Keva asked for (Dec 2026); once live they are
   * public, so do not rename one without a redirect. A branch without a slug has no page of its own.
   */
  slug?: string;
  /** The place's name on its Contact us card and in running text, e.g. "HSR Layout". */
  name: string;
  /** Shortest form, for tight lists such as the Spotlight growth tree, e.g. "HSR". */
  short: string;
  /**
   * The name in the booking form, the enquiry pop-up and the footer, e.g. "HSR Layout - Bangalore".
   * It is saved with each booking, so changing it changes how new bookings read in the admin.
   */
  label: string;
  /** Other spellings the chat and WhatsApp bot may send for this branch. */
  aka?: string[];
  group: BranchGroupId;
  /** A network clinic's own name; Keva's own branches leave it out. */
  partner?: string;
  street: string;
  city: string;
  state: string;
  pin: string;
  landmark?: string;
  /** Display form; `tel:` links are built from the digits. */
  phones: string[];
  headOffice?: boolean;
  /** The place's own page on this site, linked from its card (e.g. the Balkatmane retreat). */
  page?: { label: string; href: string };
  /** The year the branch opened; sets its place in the Spotlight growth tree. Network clinics have none. */
  opened?: number;
  /** Offered in the booking form and the enquiry pop-up. */
  booking: boolean;
  /**
   * Listed under "Our branches" in the footer when it has either of these. `mapsUrl` is the branch's own Google Maps
   * link, as Keva gave it; `mapsQuery` is a Google Maps search that should open the branch's own listing, not a list
   * of results. With neither, the branch is off the footer.
   */
  mapsUrl?: string;
  mapsQuery?: string;
  /**
   * Where Google's Street View stands in front of the branch (the coordinates of its Google listing). Set only after
   * looking at the result: Google shows the panorama nearest this point, which for some branches is another shop's
   * photo. A branch with this gets a 360° street view as its page banner; without it, the banner is a photo or the map.
   * Marathahalli's (28 Dec 2026) is the view Keva picked on Google Maps, facing the clinic.
   */
  streetView?: {
    lat: number;
    lng: number;
    /** Which way the view faces to begin with, in degrees from north (0–360). Left out, it faces north. */
    heading?: number;
    /** How far the view looks up to begin with, in degrees (down is negative). Left out, it is level. */
    pitch?: number;
  };
}

export const branches: Branch[] = data.branches as Branch[];

/** Where the branch pages live. /locations itself sends visitors to the Contact us page, which lists every branch. */
export const branchesPath = "/locations";

/** Branches that have a page of their own. */
export const branchPages = branches.filter((b) => !!b.slug);

export const branchPath = (b: Branch) => `${branchesPath}/${b.slug}`;

export const branchBySlug = (slug: string) => branchPages.find((b) => b.slug === slug);

/** The link on a branch's Contact us card: its own page on this site, if it has one. */
export function branchLink(b: Branch): { label: string; href: string } | undefined {
  return b.page ?? (b.slug ? { label: "View this clinic", href: branchPath(b) } : undefined);
}

export const headOffice = branches.find((b) => b.headOffice)!;

/** Keva's own branches (not the partner clinics in its network). */
export const ownBranches = branches.filter((b) => !b.partner);

/** Own branches in the order they opened, for the Spotlight growth tree. */
export const branchesByOpening = ownBranches.filter((b) => b.opened !== undefined).sort((a, b) => a.opened! - b.opened!);

const mapsSearch = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

/** The branch's own Google Maps listing, when one is known. */
export const branchMapsUrl = (b: Branch): string | undefined => b.mapsUrl ?? (b.mapsQuery ? mapsSearch(b.mapsQuery) : undefined);

/** The footer's "Our branches" list: each name opens the branch's Google Maps listing. */
export const footerBranches: MapLink[] = branches.flatMap((b) => {
  const mapsUrl = branchMapsUrl(b);
  return mapsUrl ? [{ name: b.label, mapsUrl }] : [];
});

/** The head office's Google Maps link (the footer's address line). */
export const headOfficeMapsUrl = branchMapsUrl(headOffice) ?? mapsSearch(`Keva Ayurveda ${headOffice.name} ${headOffice.city}`);

const areaOf = (b: Branch) => (b.headOffice ? "Head Office" : b.city === "Bengaluru" ? "Bengaluru" : b.state);

/** The clinic list of the booking form and the enquiry pop-up: every bookable branch, then online consultation. */
export const clinics: Clinic[] = [
  ...branches.filter((b) => b.booking).map((b) => ({ name: b.label, area: areaOf(b) })),
  { name: ONLINE_LOCATION, area: "Anywhere in India" },
];

/** A centre name from the chat or WhatsApp bot in this site's spelling ("Hesarghatta" → "Hesaraghatta - Bangalore"); others pass through. */
export function clinicNameFor(location: string): string {
  const want = location.trim().toLowerCase();
  const hit = branches.find((b) => b.aka?.some((a) => a.toLowerCase() === want));
  return hit ? hit.label : location;
}
