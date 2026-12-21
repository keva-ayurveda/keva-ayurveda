import type { SeoPage } from "@/lib/page-seo";

/*
 * The home care page (/home-care-services), moved from the WordPress site: Ayurveda treatments and lab tests at
 * the patient's home. The wording is the live page's (kevaayurveda.com/home-care-services/, Dec 2026), tidied for
 * spacing only. The live page's enquiry form is not rebuilt: "Book Now" and "Enquire now" open the site's enquiry popup instead (a WhatsApp chat when bookings are off).
 */

/** Head tags mirror the live WordPress page: its title, dates and picture; it has no meta description. */
export const homeCareSeo: SeoPage = {
  path: "/home-care-services",
  title: "Home care services",
  seoTitle: "Home care services - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the page.
  ogDescription:
    "Home Care Services Authentic, Affordable & Accessible Ayurveda for all ! Get Ayurveda treatments & Lab tests now at your doorstep. Our aim is to make Ayurveda Consultation, Diagnosis & Treatments more accessible for the elderly. We bring in the Best Ayurveda Care to our patients’ homes and aim to make Ayurveda care more Authentic, […]",
  ogImage: { url: "/home-care/home-care.png", width: 1536, height: 1357 },
  publishedAt: "2022-04-26T06:59:54+00:00",
  modifiedAt: "2026-08-11T09:26:28+00:00",
};

/** Where "Book Now" and "Enquire now" go when the enquiry popup is not available: a WhatsApp chat, message filled in. */
export const homeCareEnquiryHref = `https://api.whatsapp.com/send?phone=918050080058&text=${encodeURIComponent(
  "Hello, I would like to enquire about Keva Ayurveda home care services.",
)}`;

export type HomeCareIcon = "elder" | "lab";

export const homeCare = {
  title: "Home Care Services",
  tagline: "Authentic, Affordable & Accessible Ayurveda for all !",
  lead: "Get Ayurveda treatments & Lab tests now at your doorstep.",
  paragraphs: [
    "Our aim is to make Ayurveda Consultation, Diagnosis & Treatments more accessible for the elderly.",
    "We bring in the Best Ayurveda Care to our patients’ homes and aim to make Ayurveda care more Authentic, Accessible but also more Affordable and accountable to our patient’s needs.",
  ],
  book: "Book Now",
  enquire: "Enquire now",
  /** What the enquiry popup's message box starts with, so staff see the enquiry is about home care. */
  enquiryAbout: (service?: string) => (service ? `Home care: ${service}` : "Home care services"),

  image: {
    src: "/home-care/home-care.png",
    width: 1536,
    height: 1357,
    alt: "A Keva Ayurveda doctor in a white coat with a stethoscope, smiling",
  },

  /** The two services, each with the live page's list of requirements. */
  services: [
    {
      icon: "elder",
      title: "Elder Care",
      requirementsHeading: "Therapy requirements",
      requirements: [
        "Prior appointments are mandatory.",
        "No cross gender treatments.",
        "**Cancellation Policy:** In case of cancellation amount is not refundable, instead rescheduling can be done at an extra cost.",
        "**Duration:** Duration of each treatment is 1hr and if patient requires extension of treatment it will be charged extra at Rs.1,000 per hour.",
        "Customer should provide Induction Stove / Gas Stove, Kadai for therapy purpose.",
        "Removal of oil stains will be done and therapists but the cleaning of the premises will not be done.",
        "**Inclusions in Therapy** – Disposable Bed sheets, Towels, Oils & Powders.",
      ],
    },
    {
      icon: "lab",
      title: "Lab Tests",
      requirementsHeading: "Lab test requirements",
      requirements: [
        "Prior appointments are mandatory.",
        "No Pickup Charges *",
        "Reports will be shared via Email *",
        "**Cancellation Policy:** In case of cancellation amount is not refundable, instead rescheduling can be done at an extra cost.",
      ],
    },
  ] satisfies { icon: HomeCareIcon; title: string; requirementsHeading: string; requirements: string[] }[],
};
