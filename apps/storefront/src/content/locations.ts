import type { SeoPage } from "@/lib/page-seo";
import { branches, branchPath, type Branch, type BranchGroupId } from "@/content/branches";
import { site } from "@/content/site";

/*
 * Contact us (/contact-us): every Keva Ayurveda branch and network clinic, one card per place, in three groups.
 * The places themselves (names, addresses, phones) are in content/branches.ts; this file holds the page's own words.
 */

export type LocationGroupId = BranchGroupId;
export type ClinicLocation = Branch;

export interface LocationGroup {
  id: LocationGroupId;
  title: string;
  description: string;
  locations: ClinicLocation[];
}

const groupCopy: { id: LocationGroupId; title: string; description: string }[] = [
  { id: "karnataka", title: "Bengaluru & Karnataka", description: "Keva Ayurveda's own clinics, with BTM Layout as the head office." },
  { id: "other-states", title: "Other states", description: "Keva Ayurveda outside Karnataka." },
  { id: "network", title: "Our network clinics", description: "Partner clinics in the Keva Ayurveda network." },
];

export const locationGroups: LocationGroup[] = groupCopy.map((g) => ({ ...g, locations: branches.filter((b) => b.group === g.id) }));

export const allLocations = locationGroups.flatMap((g) => g.locations);

/** The state and PIN stay on one line (non-breaking spaces), so a wrap never starts a line with the dash. */
export const formatAddress = (l: ClinicLocation) => `${l.street}, ${l.city}, ${l.state}\u00a0–\u00a0${l.pin}`;

/**
 * The live Google map shown as a branch page's banner: Google's own embed of a search for the branch, which centres on
 * its listing and drops a pin. Uses the branch's `mapsQuery` (its listing by name) when it has one, otherwise its address.
 * A short maps.app.goo.gl link cannot be embedded, so `mapsUrl` is not used here.
 */
export function mapEmbedSrc(l: ClinicLocation): string {
  const query = l.mapsQuery ?? `${l.partner ?? site.name}, ${l.street}, ${l.city} ${l.pin}`;
  return `https://www.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`;
}

/** Google's own Street View embed at the branch's door (a 360° view the visitor can turn), for branches that have `streetView` set. */
export function streetViewEmbedSrc(l: ClinicLocation): string | undefined {
  const at = l.streetView;
  // cbp is "12,<heading>,,<zoom>,<pitch>", and Google counts looking up as a negative pitch.
  return at ? `https://www.google.com/maps?layer=c&cbll=${at.lat},${at.lng}&cbp=12,${at.heading ?? 0},0,0,${-(at.pitch ?? 0)}&output=svembed` : undefined;
}

/** The place's own Google Maps link when Keva gave one; otherwise a search that opens its listing when Maps knows it, or the address. */
export function directionsHref(l: ClinicLocation): string {
  if (l.mapsUrl) return l.mapsUrl;
  const query = `${l.partner ?? site.name}, ${l.street}, ${l.city} ${l.pin}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export const contactCopy = {
  title: "Visit a Keva Ayurveda clinic",
  intro: "Call the clinic nearest you, walk in, or book a consultation online.",
  /** The two facts under the intro: how many clinics and where, and when they are open. */
  facts: {
    clinics: `${allLocations.length} clinics across Karnataka and Maharashtra`,
    hours: `Open ${site.hours
      .split(" · ")
      .map((part, i) => (i ? part.toLowerCase() : part))
      .join(", ")}`,
  },
  /** The photo under the banner's green wash: the head office's reception (one of content/branch-photos.ts). */
  heroImage: "/branches/btm-layout/reception.webp",
  callLabel: (phone: string) => `Call ${phone}`,
  directions: "Get directions",
  call: "Call the clinic",
  book: "Book a consultation",
  headOffice: "Head office",
  network: "Network clinic",
  landmark: "Landmark",
};

/** Head tags mirror the live WordPress page (title and dates); the description is new, as the live page has none. */
export const contactSeo: SeoPage = {
  path: "/contact-us",
  title: "Contact us",
  seoTitle: "Contact us - Keva Ayurveda",
  description:
    "Addresses, phone numbers and directions for every Keva Ayurveda clinic in Bengaluru, Udupi and Nagpur, and our network clinics in Bengaluru and Mysuru. Open 8 AM – 8 PM, all days.",
  publishedAt: "2022-01-08T08:39:02+00:00",
  modifiedAt: "2026-12-20T00:00:00+00:00",
};

/** schema.org MedicalClinic for one place: its address and phones, and its own page when it has one. */
export function clinicJsonLd(l: ClinicLocation, siteUrl: string) {
  const origin = siteUrl.replace(/\/+$/, "");
  const url = l.slug ? `${origin}${branchPath(l)}` : `${origin}${contactSeo.path}#${l.id}`;
  return {
    "@type": "MedicalClinic",
    "@id": `${origin}${contactSeo.path}#${l.id}`,
    name: l.partner ? `${l.partner} (${site.name} network clinic)` : `${site.name} ${l.name}`,
    address: {
      "@type": "PostalAddress",
      streetAddress: l.street,
      addressLocality: l.city,
      addressRegion: l.state,
      postalCode: l.pin,
      addressCountry: "IN",
    },
    telephone: l.phones.map((p) => p.replace(/[^+\d]/g, "")),
    email: site.email,
    url,
    ...(l.partner ? {} : { openingHours: "Mo-Su 08:00-20:00", parentOrganization: { "@id": `${origin}/#organization` } }),
  };
}

/** Every place as a list, for the Contact us page. */
export function locationsJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: allLocations.map((l, i) => ({ "@type": "ListItem", position: i + 1, item: clinicJsonLd(l, siteUrl) })),
  };
}

/* ---- A branch's own page (/locations/<slug>) ---- */

/** "Bangalore" in page titles, as in the page addresses Keva chose; other cities by their own name. */
const cityInTitle = (l: ClinicLocation) => (l.city === "Bengaluru" ? "Bangalore" : l.state);

/** The plain place name: a card name with an addition ("Whitefield (ITPL)", "Maharashtra – Nagpur") gives way to the short one. */
export const branchPlace = (l: ClinicLocation) => (/[(–]/.test(l.name) ? l.short : l.name);

/** The page's heading, e.g. "Ayurvedic Clinic in BTM Layout, Bangalore". */
export const branchTitle = (l: ClinicLocation) => `Ayurvedic Clinic in ${branchPlace(l)}, ${cityInTitle(l)}`;

export const branchCopy = {
  eyebrow: `${site.name} branch`,
  since: (year: number) => `Serving patients here since ${year}`,
  facts: { address: "Address", landmark: "Landmark", phones: "Phone", hours: "Open" },
  mapTitle: (place: string) => `Google map showing ${site.name} ${place}`,
  streetViewTitle: (place: string) => `360° street view of ${site.name} ${place}`,
  findUs: "Find us on the map",
  photos: "A look at the clinic",
  reviews: {
    title: (place: string) => `What patients say about ${site.name} ${place}`,
    rating: (rating: number, count: number) => `Rated ${rating.toFixed(1)} out of 5 on Google, from ${count.toLocaleString("en-IN")} ratings`,
    stars: (stars: number) => `${stars} out of 5 stars`,
    source: "Google review",
    all: "Read all reviews on Google",
    more: "Read more",
    less: "Show less",
  },
  doctorReviews: { title: "What patients say about our doctors here", about: (doctor: string) => `About ${doctor}` },
  enquiry: {
    title: (place: string) => `Contact ${site.name} ${place}`,
    intro: "Not sure which treatment or doctor is right for you? Leave your name and number and the clinic will call you back.",
    points: ["Ask about a treatment, a doctor or the clinic's timings", "The clinic calls you back on your number", "Asking is free, with no booking needed"],
    cta: "Request a call back",
    /** The WhatsApp message the button falls back to when website enquiries are off. */
    whatsapp: (branch: string) => `Hello, I have a question for ${branch}`,
  },
  nearby: "Easy to reach from",
  doctors: "Doctors at this clinic",
  details: "Clinic details",
  book: "Book a consultation",
  directions: "Get directions",
  specialities: {
    title: "What we treat",
    text: `${site.name} doctors treat a wide range of conditions with authentic Ayurveda. Talk to the clinic about the care you need.`,
  },
  others: { title: "Other Keva Ayurveda branches", all: "See all clinics and network clinics" },
};

/** Head tags for a branch page. New pages (the live site has none at these addresses), under Contact us in the breadcrumb. */
export function branchSeo(l: ClinicLocation): SeoPage {
  const title = branchTitle(l);
  return {
    path: branchPath(l),
    title,
    parent: { name: contactSeo.title, path: contactSeo.path },
    seoTitle: `${title} - ${site.name}`,
    description: `${site.name} ${l.name}: ${formatAddress(l).replace(/\u00a0/g, " ")}. Call ${l.phones[0]}, get directions or book a consultation. Open ${site.hours.replace(" · ", ", ")}.`,
    publishedAt: "2026-12-22T00:00:00+00:00",
    modifiedAt: "2026-12-22T00:00:00+00:00",
  };
}
