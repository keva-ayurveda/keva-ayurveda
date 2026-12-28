import type { SeoPage } from "@/lib/page-seo";

/*
 * The Swarnabindu Prashana page (/swarnabindu), moved from the WordPress site: the immunising drops for children,
 * what they do, and the days of the year they are given on. The wording is the live page's
 * (kevaayurveda.com/swarnabindu/, Dec 2026), tidied for capitals and spacing only. The live page's enquiry form
 * is not rebuilt: "Enquire about dates" opens the site's enquiry popup instead (a WhatsApp chat when bookings are off).
 * Its sixth feature card ("Let's do it mama") is left out; the "Download Now" link it carried is kept beside the dates.
 */

/** Head tags mirror the live WordPress page: its title, dates and picture; it has no meta description. */
export const swarnabinduSeo: SeoPage = {
  path: "/swarnabindu",
  title: "Swarnabindu",
  seoTitle: "Swarnabindu - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the page.
  ogDescription:
    "swarnabindu prashana swarnabindu prashana Get your children immunised now using Swarnabindu Prashana, one of the most comprehensive immunizing methods noted in Ayurveda. It is a safe Ayurvedic combination which is beneficial for normal growth and development of children. Please consult our Doctor for more information. CHECK DATES features of treatment Increases Immunity Improves digestion & […]",
  ogImage: { url: "/swarnabindu/swarna-bindu.png", width: 430, height: 387 },
  publishedAt: "2022-04-05T16:51:31+00:00",
  modifiedAt: "2025-11-25T15:19:35+00:00",
};

export type SwarnabinduIcon = "immunity" | "digestion" | "memory" | "allergy" | "senses";

export const swarnabindu = {
  title: "Swarnabindu Prashana",
  intro: [
    "Get your children immunised now using Swarnabindu Prashana, one of the most comprehensive immunizing methods noted in Ayurveda. It is a safe Ayurvedic combination which is beneficial for normal growth and development of children. Please consult our Doctor for more information.",
  ],
  image: { src: "/swarnabindu/swarna-bindu.png", alt: "A child being given Swarnabindu Prashana drops", width: 430, height: 387 },
  checkDates: "Check dates",
  enquire: "Enquire about dates",
  /** What the enquiry popup's message box starts with, and the WhatsApp message used when the popup is not available. */
  enquiryMessage: "Hello, please share the upcoming Swarnabindu Prashana dates.",
  /** The hidden tag the enquiry carries, so the API sends the dates poster (swarnabindu dates enquiry; see SWARNABINDU.md). */
  enquiryTag: "swarnabindu_dates",

  features: {
    heading: "Features of treatment",
    /** The live cards: the verb as the card's heading, what it does under it. */
    items: [
      { icon: "immunity", label: "Increases", text: "Immunity" },
      { icon: "digestion", label: "Improves", text: "Digestion & skin tone" },
      { icon: "memory", label: "Improves", text: "Memory, concentration & learning ability" },
      { icon: "allergy", label: "Prevents", text: "Recurrent infections, asthma & other allergic conditions" },
      { icon: "senses", label: "Improves", text: "Speech, hearing & visual acuity" },
    ] satisfies { icon: SwarnabinduIcon; label: string; text: string }[],
  },

  general: {
    heading: "General features",
    items: [
      "Swarnabindu Prashana is prepared using its bio-available form along with immuno modulators and brain tonics.",
      "It is administered on the day of Pushya Nakshatra of every month to impart greater efficacy.",
      "No side effects.",
      "Administering the Swarnabindu Prashana from birth to the age of 16 years gives excellent benefits.",
    ],
  },

  dates: {
    heading: (year: number) => `Swarnabindu Prashana Dates for ${year}`,
    columns: ["Month", "Date", "Day"],
    /*
     * The dates built into the site, used until they are saved in the admin (Content > Swarnabindu; Keva-owned, see
     * SWARNABINDU.md). From Keva's 2027 poster (Dec 2026); every weekday checked against the calendar. The month and
     * weekday shown are worked out from each date (lib/swarnabindu.ts).
     */
    builtIn: [
      "2027-01-23",
      "2027-02-19",
      "2027-03-18",
      "2027-04-15",
      "2027-05-12",
      "2027-06-08",
      "2027-07-06",
      "2027-08-02",
      "2027-08-30",
      "2027-09-26",
      "2027-10-23",
      "2027-11-19",
      "2027-12-17",
    ],
    poster: {
      src: "/swarnabindu/dates-2027.webp",
      alt: "Keva Ayurveda Swarnabindu 2027 poster: the thirteen dates of the year, with what the drops help with",
      width: 1149,
      height: 1626,
    },
    /** The live page's "Download Now": saves the poster. */
    download: (year: number) => `Download the ${year} dates`,
    downloadName: (year: number, src: string) => `keva-ayurveda-swarnabindu-${year}.${src.split("?")[0]?.split(".").pop() || "webp"}`,
  },
} as const;
