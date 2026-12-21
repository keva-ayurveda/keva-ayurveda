import type { SeoPage } from "@/lib/page-seo";

/*
 * The Swarnabindu Prashana page (/swarnabindu), moved from the WordPress site: the immunising drops for children,
 * what they do, and the days of the year they are given on. The wording is the live page's
 * (kevaayurveda.com/swarnabindu/, Dec 2026), tidied for capitals and spacing only. The live page's enquiry form
 * is not rebuilt: "Enquire now" opens the site's enquiry popup instead (a WhatsApp chat when bookings are off).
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
  enquire: "Enquire now",
  /** What the enquiry popup's message box starts with. */
  enquiryAbout: "Swarnabindu Prashana",
  /** The WhatsApp message used when the popup is not available. */
  enquiryMessage: "Hello, I would like to enquire about Swarnabindu Prashana at Keva Ayurveda.",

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
    heading: "Swarnabindu Prashana Dates for 2026",
    columns: ["Month", "Date", "Day"],
    /*
     * As on the live page, except 1 February: the live table says Monday, the poster (and the calendar) say
     * Sunday, so Sunday is used.
     */
    rows: [
      ["January", "04", "Sunday"],
      ["January", "05", "Monday"],
      ["February", "01", "Sunday"],
      ["February", "28", "Saturday"],
      ["March", "27", "Friday"],
      ["March", "28", "Saturday"],
      ["April", "24", "Friday"],
      ["May", "21", "Thursday"],
      ["June", "17", "Wednesday"],
      ["July", "15", "Wednesday"],
      ["August", "11", "Tuesday"],
      ["September", "08", "Tuesday"],
      ["October", "05", "Monday"],
      ["November", "01", "Sunday"],
      ["November", "28", "Saturday"],
      ["December", "26", "Saturday"],
    ],
    poster: {
      src: "/swarnabindu/dates-2026.jpeg",
      alt: "Keva Ayurveda Swarna Bindu 2026 poster with the sixteen dates of the year",
      width: 1130,
      height: 1600,
    },
    /** The live page's "Download Now": saves the poster. */
    download: "Download the 2026 dates",
    downloadName: "keva-ayurveda-swarnabindu-2026.jpeg",
  },
} as const;
