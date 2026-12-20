import type { SeoPage } from "@/lib/page-seo";
import { retreatPath } from "@/content/retreat";
import { site } from "@/content/site";

/*
 * Contact us (/contact-us): every Keva Ayurveda clinic and network clinic, laid out as one card per place.
 * Addresses, landmarks and phone numbers are the live WordPress page's (kevaayurveda.com/contact-us/, Dec 2026),
 * tidied for spacing and spelling only. The booking form's clinic list is separate (`clinics` in content/site.ts):
 * it holds only the clinics that take online bookings.
 */

export type LocationGroupId = "karnataka" | "other-states" | "network";

export interface ClinicLocation {
  /** Anchor id on the page, e.g. /contact-us#hsr-layout. */
  id: string;
  /** Card title, as the live page names the place. */
  name: string;
  /** A network clinic's own name; Keva's own clinics leave it out. */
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
}

export interface LocationGroup {
  id: LocationGroupId;
  title: string;
  description: string;
  locations: ClinicLocation[];
}

export const locationGroups: LocationGroup[] = [
  {
    id: "karnataka",
    title: "Bengaluru & Karnataka",
    description: "Keva Ayurveda's own clinics, with BTM Layout as the head office.",
    locations: [
      {
        id: "btm-layout",
        name: "BTM Layout",
        street: "#28, 5th Cross, 35th Main, BTM Layout 2nd Stage",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560068",
        phones: ["+91 80 4151 0441", "+91 80 4207 5584", "+91 80508 01515"],
        headOffice: true,
      },
      {
        id: "hsr-layout",
        name: "HSR Layout",
        street: "#600, 15th Cross, 14th Main, HSR Layout Sector 4",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560102",
        landmark: "Near HSR Layout BDA Complex",
        phones: ["+91 90712 08079", "+91 80508 01515"],
      },
      {
        id: "indiranagar",
        name: "Indiranagar",
        street: "#138, Ground Floor, 2nd Main, 2nd Stage, Domlur, Indiranagar",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560071",
        landmark: "Near Inventory",
        phones: ["+91 80 4160 5253", "+91 80508 01515"],
      },
      {
        id: "marathahalli",
        name: "Marathahalli",
        street: "No. 386/A, 5th A Cross, 8th Main, BEML Layout, Thubarahalli, Varthur Hobli, Whitefield Post",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560066",
        landmark: "Opposite Ramdev Sagar Restaurant",
        phones: ["+91 80 4094 5508", "+91 80508 01515"],
      },
      {
        id: "whitefield-itpl",
        name: "Whitefield (ITPL)",
        street: "#98, 2nd Cross, Gandhipuram, Whitefield",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560066",
        landmark: "Beside OSSR Kids Pre School",
        phones: ["+91 90698 22999", "+91 90698 55999"],
      },
      {
        id: "jp-nagar",
        name: "JP Nagar",
        street: "No. 472, 1st Floor, Kothanur Main Road, RBI Layout, JP Nagar 7th Phase",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560078",
        landmark: "Opposite Neighbourhood Hospital",
        phones: ["+91 80885 91110", "+91 80508 01515"],
      },
      {
        id: "hesarghatta",
        name: "Hesarghatta",
        street: "#4 & 5, MM Heights, Opposite Sapthagiri NPS University, Chikkasandra, Hesaraghatta Main Road",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560090",
        landmark: "Highland Hotel",
        phones: ["+91 90350 34425", "+91 80 2839 6918"],
      },
      {
        id: "balkatmane-udupi",
        name: "Balkatmane – Udupi",
        street: "#314, Beloor Village, Malladi, Kundapur Taluk",
        city: "Udupi",
        state: "Karnataka",
        pin: "576221",
        phones: ["+91 80500 80058"],
        page: { label: "View the retreat", href: retreatPath },
      },
    ],
  },
  {
    id: "other-states",
    title: "Other states",
    description: "Keva Ayurveda outside Karnataka.",
    locations: [
      {
        id: "nagpur",
        name: "Maharashtra – Nagpur",
        street: "Mouza Chikhali, Gruhnirman Niwasi Sangh, Kachimet, Amravati Road",
        city: "Nagpur",
        state: "Maharashtra",
        pin: "440033",
        phones: ["+91 90221 47584", "+91 80555 88064"],
      },
    ],
  },
  {
    id: "network",
    title: "Our network clinics",
    description: "Partner clinics in the Keva Ayurveda network.",
    locations: [
      {
        id: "nagarbhavi",
        name: "Nagarabhavi",
        partner: "Dhanwantareeyam Chikitsalaya",
        street: "#275, 2nd Main, 4th Cross, NGEF Layout, Mallathalli",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560056",
        phones: ["+91 80 4151 0441", "+91 80508 01515"],
      },
      {
        id: "mysore",
        name: "Mysore",
        partner: "Prajwal Ayurveda Center",
        street: "#44, Near Lion's School, 2nd Stage, HUDCO, Bannimantap",
        city: "Mysuru",
        state: "Karnataka",
        pin: "570015",
        phones: ["+91 80 4151 0441", "+91 80508 01515"],
      },
    ],
  },
];

export const allLocations = locationGroups.flatMap((g) => g.locations);

/** The state and PIN stay on one line (non-breaking spaces), so a wrap never starts a line with the dash. */
export const formatAddress = (l: ClinicLocation) => `${l.street}, ${l.city}, ${l.state}\u00a0–\u00a0${l.pin}`;

/** Google Maps search for the place; it opens the clinic's listing when Maps knows it, otherwise the address. */
export function directionsHref(l: ClinicLocation): string {
  const query = `${l.partner ?? site.name}, ${l.street}, ${l.city} ${l.pin}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export const contactCopy = {
  eyebrow: "Contact us",
  title: "Visit a Keva Ayurveda clinic",
  intro: `${allLocations.length} clinics across Karnataka and Maharashtra, open ${site.hours.replace(" · ", ", ").toLowerCase()}. Call the clinic nearest you or book a consultation online.`,
  quick: {
    consult: "Consultations",
    treatment: "Treatments",
    email: "Email",
    hours: "Open",
  },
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

/** schema.org MedicalClinic per place, so search engines can show each clinic's address and phone. */
export function locationsJsonLd(siteUrl: string) {
  const origin = siteUrl.replace(/\/+$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: allLocations.map((l, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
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
        url: `${origin}${contactSeo.path}#${l.id}`,
        ...(l.partner ? {} : { openingHours: "Mo-Su 08:00-20:00", parentOrganization: { "@id": `${origin}/#organization` } }),
      },
    })),
  };
}
