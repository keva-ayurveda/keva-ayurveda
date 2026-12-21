import type { SeoPage } from "@/lib/page-seo";

/*
 * The COVID-19 safety page (/covid-19), moved from the WordPress site: the founder's letter to customers on the
 * protocols every branch follows. The wording is the live page's (kevaayurveda.com/covid-19/, Dec 2026), tidied
 * for spacing only. `**bold**` markers are rendered by the page.
 */

/** Head tags mirror the live WordPress page: its title, dates and banner; it has no meta description. */
export const covidSeo: SeoPage = {
  path: "/covid-19",
  title: "Covid 19",
  seoTitle: "Covid 19 - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the letter.
  ogDescription:
    "Dear Customer, We at Keva Ayurveda look forward to welcome you and would like to assure you that the safety and wellness of our Customer and staff is our foremost objective. As we continue to offer the best Ayurveda Consultation & services across our branches, we provide you with the assurance you require In line […]",
  ogImage: { url: "/covid/safety-assured.jpg", width: 1920, height: 650 },
  publishedAt: "2022-03-20T09:37:49+00:00",
  modifiedAt: "2022-09-26T13:13:16+00:00",
};

export type CovidIcon = "phone" | "thermometer" | "clock" | "spray" | "mask" | "video" | "bed";

export const covid = {
  title: "Covid 19",
  book: "Book a consultation",
  lead: "We're ready to welcome you. The protocols every Keva Ayurveda branch follows for your safety.",

  /** The live page's banner. Its wording is drawn into the picture, so `alt` repeats all of it. */
  banner: {
    src: "/covid/safety-assured.jpg",
    width: 1920,
    height: 650,
    alt: "Keva Ayurveda, Good Health for All. Safety assured: we're ready to welcome you. Temperature checks, hand-washing and sanitizing; protective masks and gloves for staff; thorough cleaning and sanitizing; alternative rooms for treatments; WHO and MoHFW guidelines followed; social distancing for consultations.",
  },

  greeting: "Dear Customer,",
  intro:
    "We at Keva Ayurveda look forward to welcome you and would like to assure you that the safety and wellness of our Customer and staff is our foremost objective. As we continue to offer the best Ayurveda Consultation & services across our branches, we provide you with the assurance you require In line with government mandate against COVID 19 pandemic. We have set common protocol and practices across all our branches.",

  // Each `text` is the live page's wording; the short `title` above it is added for the new layout.
  protocolsHeading: "Our protocol across all branches",
  protocols: [
    { icon: "phone", title: "Phone screening", text: "Screening of every customer over the phone based on the location and symptoms before confirming appointments." },
    { icon: "thermometer", title: "Fever clinic referrals", text: "Cough, Cold Fever Patients are referred to Fever Clinics over the phone itself during online consultations." },
    { icon: "clock", title: "Limited appointments", text: "Limited Appointments are given for Consultation & treatments with an ample time of 30 mins duration for each." },
    { icon: "spray", title: "Regular disinfection", text: "Consultation area & treatment area is regularly disinfected." },
    {
      icon: "mask", title: "Masks, sanitizing and distancing",
      text: "Regular Sanitization / washing of hands, Temperature Checks, Wearing of Mask & maintaining social distancing is mandatory for visitors and staff alike.",
    },
    {
      icon: "video", title: "Online clinic",
      text: "With your safety as our priority, we offer exclusive Online Clinic wherein Online Consultations, Online Prescriptions, Online Delivery of Medicines are made available to you.",
    },
    { icon: "bed", title: "In-patient facility", text: "In-Patient facility is also available at Keva Ayurveda, BTM layout branch to avoid frequent travelling." },
  ] satisfies { icon: CovidIcon; title: string; text: string }[],

  insurance: {
    text: "Keva Ayurveda* is NABH accredited Ayurveda Centre, Registered under Govt of India & approved by IRDA, this enables all Ayurveda treatments to be covered under cashless or reimbursement basis at Keva Ayurveda*, **BTM layout branch only**, subject to your insurance Policies Terms & Conditions.",
    link: { label: "More about insurance", href: "/medical-insurance" },
  },

  closing:
    "Thank you for your co-operation and support in this regard. Keva Ayurveda ensures a Safe & Hygienic Ayurveda Experience. Fighting Corona Virus with you. Stay Calm & Stay Safe.",

  signOff: {
    thanks: "Thank you,",
    name: "Dr. Krishna Kumar S",
    role: "Founder & CEO",
    company: "Keva Ayurveda Healthcare Pvt Ltd",
  },

  contact: {
    hoursLabel: "Open",
  },
};
