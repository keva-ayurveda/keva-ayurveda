import type { SeoPage } from "@/lib/page-seo";

/*
 * The insurance page (/medical-insurance), moved from the WordPress site. The wording is the live
 * page's; `**bold**` markers are rendered by the page. It is an information page that leads to
 * the Book your consultation page: no claim is processed online.
 */

export const insuranceSeo: SeoPage = {
  path: "/medical-insurance",
  title: "Insurance",
  seoTitle: "Insurance - Keva Ayurveda",
  // The live page has no meta description; this is its Open Graph text.
  ogDescription:
    "GIC Empanelled Insurance Support at Keva Ayurveda! Keva Ayurveda is Proud to be Empanelled with the General Insurance Council. Making Authentic Ayurveda More Accessible Through Insurance. We are delighted to announce that Keva Ayurveda has been successfully empanelled with the General Insurance Council (GIC) and is now part of the GIC Common Empanelment Network.",
  ogImage: { url: "/insurance/gic-empanelled.jpeg", width: 1536, height: 519 },
  publishedAt: "2022-03-20T09:45:10+00:00",
  modifiedAt: "2026-10-13T11:32:43+00:00",
};

export type Logo = { name: string; src: string; width: number; height: number };

const logo = (name: string, file: string, width: number, height: number): Logo => ({ name, src: `/insurance/${file}`, width, height });

export const insurance = {
  hero: {
    title: "Insurance",
    lead: "Making Authentic Ayurveda More Accessible Through Insurance",
    image: "/hero/slide-gic.webp",
    facts: ["GIC empanelled", "IRDA approved", "ROHINI registered", "NABH accredited"],
    /** "Enquire now": the popup's message, and the WhatsApp text when website enquiries are off. */
    enquiry: {
      about: "Insurance cover for Ayurveda treatment",
      whatsapp: "Hello, I would like to know if my insurance covers Ayurveda treatment at Keva Ayurveda.",
    },
  },

  /**
   * The small insurance card shown under the doctors on the home page and on /best-ayurveda-doctor-in-bangalore
   * (components/sections/home/insurance-banner.tsx). Every fact is this page's own: the GIC empanelment and its ID,
   * cashless / reimbursement, IRDA / ROHINI, and the BTM Layout note.
   */
  banner: {
    eyebrow: "GIC empanelled",
    /** The GIC trophy, cut out of this page's banner photo (/hero/slide-gic.webp) so it sits on the card's green. */
    trophy: { src: "/insurance/gic-trophy.webp", width: 360, height: 392, alt: "Trophy from the General Insurance Council: Keva Ayurveda Healthcare Pvt. Ltd is a General Insurance Council empanelled hospital" },
    /** The label under the picture, with the empanelment ID. */
    seal: { title: "GIC Empanelled Hospital", idLabel: "Empanelment ID", id: "1005793" },
    title: "Your Ayurveda treatment can be covered by insurance",
    text: "Keva Ayurveda is empanelled with the General Insurance Council, so patients can avail cashless or reimbursement-based cover for Ayurveda treatments.",
    facts: ["Cashless", "Reimbursement", "IRDA approved", "ROHINI registered"],
    check: "Check your cover",
    more: { label: "How insurance works", href: "/medical-insurance" },
    note: "At the BTM Layout branch, subject to your health insurance policy’s terms and conditions.",
  },

  gic: {
    heading: "GIC Empanelled Insurance Support at Keva Ayurveda!",
    lead: "Keva Ayurveda is Proud to be Empanelled with the General Insurance Council",
    paragraphs: [
      "We are delighted to announce that Keva Ayurveda has been successfully empanelled with the General Insurance Council (GIC) and is now part of the GIC Common Empanelment Network.",
      "This empanelment is an important step towards our vision of making Authentic, Affordable & Accessible Ayurveda available to more patients through the insurance ecosystem.",
    ],
    closing:
      "We are proud to take this step towards bringing Ayurveda and insurance-supported healthcare closer together, while continuing our commitment to quality, transparency and patient-centric Ayurveda care.",
    motto: "Authentic. Affordable. Accessible.",
    detailsHeading: "Our GIC Empanelment Details",
    details: [
      { label: "Hospital", value: "Keva Ayurveda" },
      { label: "Empanelment", value: "General Insurance Council – Common Empanelment Network" },
      { label: "Empanelment ID", value: "1005793" },
    ],
  },

  patients: {
    heading: "What This Means for Our Patients",
    paragraphs: [
      "Eligible patients may be able to access insurance support for covered Ayurveda treatments, subject to the terms and conditions of their individual insurance policy and the applicable approval process.",
    ],
    listLead: "Our dedicated Insurance & Admissions Team can assist patients with:",
    items: [
      { icon: "card", text: "Cashless / reimbursement-related processes, wherever applicable" },
      { icon: "document", text: "Required documentation and insurance formalities" },
      { icon: "handshake", text: "Coordination with the insurer / TPA" },
      { icon: "clipboard", text: "Guidance regarding treatment eligibility and pre-authorisation requirements" },
    ],
  },

  cashless: {
    heading: "Cashless & Reimbursement Facility at Keva Ayurveda!",
    paragraphs: [
      "**Keva Ayurveda** is a **NABH-accredited Ayurveda hospital** and a **Government of Karnataka registered Ayurveda centre**, offering authentic Ayurvedic treatments under qualified doctors. We are also **approved by the Insurance Regulatory and Development Authority (IRDA)**, enabling patients to **avail cashless or reimbursement-based insurance coverage** for Ayurvedic treatments.",
      "Many of the **leading health insurance companies** and **Third-Party Administrators (TPAs)** include **Keva Ayurveda (BTM Layout)** in their network, making it easier for patients to receive **cashless Ayurveda treatment** or claim **Ayurveda reimbursement** without hassle.",
    ],
    /** Shown as a callout between the two paragraphs' column and the ROHINI block. */
    note: "Currently, this facility is available **exclusively at Keva Ayurveda – BTM Layout branch**, subject to your **health insurance policy’s terms and conditions**.",
  },

  rohini: {
    heading: "ROHINI Registration for Faster Claim Processing",
    paragraphs: [
      "**Keva Ayurveda (BTM Layout)** is also **registered under ROHINI (Registry of Hospitals in Network of Insurance)** – a centralized database of hospitals and day-care centres maintained for health insurance stakeholders.",
      "Each registered healthcare centre is assigned a unique **13-digit GS1 Global Location Number (GLN)**, which helps in **faster and more transparent insurance claim settlements**.",
      "Our **ROHINI-registered status** ensures that your **Ayurvedic treatment claims** are processed quickly and efficiently through the official insurance network.",
    ],
  },

  why: {
    heading: "Why Choose Keva Ayurveda for Insured Ayurvedic Treatments?",
    items: [
      { icon: "award", text: "NABH Accredited Ayurveda Hospital" },
      { icon: "shield", text: "IRDA Approved – Insurance Covered Ayurveda Centre" },
      { icon: "wallet", text: "Cashless and Reimbursement Ayurveda Treatments" },
      { icon: "handshake", text: "Recognized by Leading Health Insurance Companies & TPAs" },
      { icon: "timer", text: "ROHINI Registered for Fast Claim Settlements" },
      { icon: "stethoscope", text: "Expert Ayurvedic Doctors & Evidence-Based Therapies" },
    ],
  },

  coverage: {
    heading: "Get Insurance Coverage for Ayurvedic Treatments",
    paragraphs: [
      "At **Keva Ayurveda**, we provide **authentic, affordable, and insurance-covered Ayurvedic treatments** for various health concerns such as arthritis, back pain, skin diseases, PCOS, migraine, stress, digestive issues, and lifestyle disorders.",
      "Several **leading health insurance companies** and **Third-Party Administrators (TPAs)** recognize **Keva Ayurveda BTM Layout** for **cashless Ayurveda treatment** and **Ayurvedic reimbursement claims**.",
      "To check your **eligibility for cashless Ayurveda insurance** or **file a reimbursement claim**, contact our **Insurance Helpdesk at Keva Ayurveda BTM Layout**.",
    ],
    /** The helpdesk number printed under this section on the live page. */
    phone: "+91 8050080058",
  },

  /** Logos are background-free files (PNG cut-outs, or the company's vector logo) so they sit on the page colour. */
  networks: [
    {
      id: "cashless-insurers",
      heading: "Cashless Empanelled Insurance Companies",
      logos: [
        logo("Acko", "acko.png", 928, 223),
        logo("Navi", "navi.png", 950, 252),
        logo("Aditya Birla Health", "aditya-birla-health.png", 375, 300),
        logo("SBI General Insurance", "sbi-general.png", 561, 258),
        logo("ICICI Lombard General Insurance", "icici-lombard.svg", 165, 40),
        logo("ManipalCigna Health Insurance", "manipal-cigna.png", 961, 221),
      ],
    },
    {
      id: "reimbursement-insurers",
      heading: "Reimbursement Empanelled Insurance Companies",
      logos: [
        logo("Reliance General Insurance", "reliance-general.svg", 172, 49),
        logo("Tata AIG Insurance", "tata-aig.png", 140, 135),
        logo("HDFC ERGO General Insurance", "hdfc-ergo.svg", 124, 130),
        logo("Max Bupa Health Insurance", "max-bupa.png", 256, 142),
        logo("Star Health Insurance", "star-health.png", 239, 103),
        logo("Religare Health Insurance", "religare-health.png", 285, 48),
        logo("The Oriental Insurance Company", "oriental-insurance.svg", 316, 103),
        logo("Bajaj Allianz General Insurance", "bajaj-allianz.svg", 180, 23),
      ],
    },
    {
      id: "tpas",
      heading: "Third Party Administrators (TPAs)",
      logos: [
        logo("Vipul MedCare", "vipul-medcare.png", 950, 178),
        logo("Paramount Health", "paramount-health.png", 1029, 300),
        logo("Vidal Health Insurance TPA", "vidal-health.png", 1536, 282),
        logo("FHPL", "fhpl.png", 532, 300),
      ],
    },
  ],

  enquiry: {
    heading: "Does your medical insurance policy cover Ayurveda treatments?",
    paragraphs: [
      "However, if your medical needs are covered by the company you work for under a corporate health insurance scheme you may immediately contact your HR/Employee Benefits Manager OR the insurance TPA who services your insurance policy.",
      "We will be happy to support you to ascertain if Ayurveda care is covered under your policy and attendant special terms and conditions.",
    ],
    /** "If you are still not sure please contact us … / email … / book a consultation". */
    unsure: "If you are still not sure, please contact us, email your query or book a consultation.",
    phone: "+91 8050056033",
    email: "info@kevaayurveda.com",
  },
} as const;
