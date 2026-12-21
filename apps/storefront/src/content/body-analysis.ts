import type { SeoPage } from "@/lib/page-seo";

/*
 * The body analysis page (/body-analysis), moved from the WordPress site: what Prakruti (a person's constitution)
 * is. The wording is the live page's (kevaayurveda.com/body-analysis/, Dec 2026), tidied for spacing only. The
 * live page has just this heading and two paragraphs, so nothing else is said here. Its enquiry form is not
 * rebuilt: "Enquire now" opens the site's enquiry popup instead (a WhatsApp chat when bookings are off).
 */

/**
 * Head tags mirror the live WordPress page: its title and dates; it has no meta description. No Open Graph
 * picture: the live page's is a partner logo from the footer strip, not a picture of this page.
 */
export const bodyAnalysisSeo: SeoPage = {
  path: "/body-analysis",
  title: "Body Analysis",
  seoTitle: "Body Analysis - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the page.
  ogDescription:
    "Prakruti Analysis According to Ayurveda, the five elements (fire, earth, water, air & space) in their biological form combine to form three basic energies in the body. These three basic energies are the primary life forces or biological humors, called doshas in Ayurveda. These three primary doshas are vata, pitta and kapha. They help regulate […]",
  publishedAt: "2022-04-06T03:37:07+00:00",
  modifiedAt: "2022-09-26T13:13:54+00:00",
};

export const bodyAnalysis = {
  title: "Prakruti Analysis",
  /**
   * The banner photo: a pulse being read at the wrist, the way a constitution is assessed. From Unsplash, by
   * Andreas Andreas Conrad (see docs/treatment-hero-photos.md).
   */
  hero: "/body-analysis/pulse-reading.webp",
  paragraphs: [
    "According to Ayurveda, the five elements (fire, earth, water, air & space) in their biological form combine to form three basic energies in the body. These three basic energies are the primary life forces or biological humors, called doshas in Ayurveda. These three primary doshas are vata, pitta and kapha. They help regulate physical functionings within our body, besides providing us with our individual physical characteristics.",
    "The constitution of a person is primarily determined by the dominant dosha. Your predominant dosha could be any one of the three, a combination of any two or all the three in a balanced form.",
  ],
  /** The three doshas the text names; shown as name tiles only, with no description added. */
  doshasHeading: "The three doshas",
  doshas: ["Vata", "Pitta", "Kapha"],
  book: "Book a consultation",
  enquire: "Enquire now",
  /** What the enquiry popup's message box starts with. */
  enquiryAbout: "Prakruti (body) analysis",
  /** The WhatsApp message used when the enquiry popup is not available. */
  whatsappMessage: "Hello, I would like to know about Prakruti analysis at Keva Ayurveda.",
} as const;
