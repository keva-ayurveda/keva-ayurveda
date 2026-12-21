import type { SeoPage } from "@/lib/page-seo";

/*
 * The case studies page (/case-studies), moved from the WordPress site: twelve clinical case reports written by
 * Keva's doctors. The reports themselves are in case-studies-data.ts. The live page's enquiry form and partner
 * logo strip are not rebuilt: the site's own booking and enquiry buttons stand in for them.
 */

/**
 * Head tags mirror the live WordPress page: its title and dates; it has no meta description. No Open Graph
 * picture: the live page's is an anatomy diagram from inside one report, not a picture of this page.
 */
export const caseStudiesSeo: SeoPage = {
  path: "/case-studies",
  title: "Case Studies",
  seoTitle: "Case Studies - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the first report.
  ogDescription:
    "Case Studies Case Study 1: Management of Amavata (Rheumatoid Arthritis) Through Integrative Ayurvedic Panchakarma Author: Dr. Krishna Kumar, Dr. DeepikaInstitution: Keva Ayurveda Healthcare Pvt. Ltd., Bangalore, IndiaKeywords: Rheumatoid Arthritis, Amavata, Panchakarma, Valuka Sweda, Virechana, Simhanada Guggulu, Amavatari Rasa, Inflammatory Markers, Ayurveda Abstract Rheumatoid Arthritis (RA) is a systemic autoimmune condition characterized by chronic symmetrical joint inflammation, morning […]",
  publishedAt: "2025-08-06T07:24:52+00:00",
  modifiedAt: "2026-09-21T10:37:54+00:00",
};

export const caseStudiesPage = {
  title: "Case Studies",
  /**
   * The banner photo: a doctor writing on a patient's chart. From Unsplash, by Vitaly Gariev (see
   * docs/treatment-hero-photos.md).
   */
  hero: "/case-studies/doctor-writing-chart.webp",
  /** The label before each report's number, as on the live page ("Case Study 1: ..."). */
  label: "Case Study",
  book: "Book a consultation",
  enquire: "Enquire now",
  /** What the enquiry popup's message box starts with. */
  enquiryAbout: "A case study",
  /** The WhatsApp message used when the enquiry popup is not available. */
  whatsappMessage: "Hello, I read a case study on the Keva Ayurveda website and would like to know more.",
} as const;
