import type { SeoPage } from "@/lib/page-seo";

/*
 * Holistic Care, at the original page's own address (/best-ayurveda-hospital-in-india; the menu calls it "Holistic Care"):
 * the redesign of kevaayurveda.com/best-ayurveda-hospital-in-india, which the
 * original menu lists as "Integrated Care" (renamed Holistic Care, Keva decision, Dec 2026). The wording is the original page's, with its spelling mistakes corrected
 * and nothing added.
 */

/**
 * Head tags mirror the live WordPress page: its title ("Ayurveda Tourism") and dates. The live page has no meta
 * description; this one is ours. No Open Graph picture: the live one is a small icon with no size recorded.
 */
export const integratedCareSeo: SeoPage = {
  path: "/best-ayurveda-hospital-in-india",
  title: "Holistic Care",
  seoTitle: "Ayurveda Tourism - Keva Ayurveda",
  description:
    "Keva Ayurveda's integrated approach to all diseases: Ayurveda, Yoga and Naturopathy at an NABH accredited, IRDAI approved and ROHINI registered centre in Bangalore.",
  publishedAt: "2022-01-08T08:38:09+00:00",
  modifiedAt: "2025-06-25T06:08:14+00:00",
};

export const integratedCare = {
  path: integratedCareSeo.path,
  eyebrow: "Ayurveda | Yoga | Naturopathy",
  title: "Holistic Care",
  intro: "An integrated approach to all diseases, at the best Ayurveda clinic and hospital in Bangalore.",
  /** Banner photo by Tim Wing on Unsplash (credit and source in docs/treatment-hero-photos.md). */
  image: "/integrated-care/ayurveda-treatment-room.webp",
  imageAlt: "An Ayurveda treatment room with a wooden treatment table and a brass Shirodhara pot",
  /** The faded photo behind "Why Keva Ayurveda?". */
  whyImage: "/hero/hero-fertility-wide.webp",
} as const;

/** The footnote for the points that carry an asterisk. */
export const integratedInsuranceNote = "*Subject to your Insurance Policy. T&C apply.";

/** The four features under the original banner, shown on the dark panel beside the seals. `icon` is a name from components/ui/icon.tsx. */
export const integratedFeatures = [
  { icon: "badge", title: "NABH Accredited" },
  { icon: "shield", title: "Insurance Coverage Treatment" },
  { icon: "stethoscope", title: "Expert Ayurveda Doctors" },
  { icon: "concierge", title: "Ayurveda Concierge & Services" },
] as const;

/** The seals beside "Why Keva Ayurveda?": the three registrations the original page names. Only NABH has official artwork so far. */
export const integratedSeals = [
  { name: "NABH", note: "Accredited", logo: "/accreditations/nabh.webp" },
  { name: "IRDAI", note: "Approved" },
  { name: "ROHINI", note: "Registered" },
];

/**
 * A short "About" for this landing page, cut down from the original page's two long paragraphs (every fact is theirs, none added);
 * the full story is on /about-us, which the button opens.
 */
export const integratedAbout = {
  title: "About Keva Ayurveda",
  paragraphs: [
    "Keva Ayurveda is an NABH Accredited, IRDAI Approved and ROHINI registered company that began its operation in 2011. Headed by Dr. Krishna Kumar and headquartered in Bangalore, it offers Ayurveda consultation and treatments under the guidance of qualified and experienced Ayurveda doctors.",
    "Rated as the Best Ayurveda Hospital in India and considered the Most Reliable by patients on Practo, Lybrate and Google, Keva Ayurveda is visited by patients from across India and abroad.",
  ],
  cta: { label: "Know more", href: "/about-us" },
} as const;

/** "Explore Keva Ayurveda": the centre's own photos, from the original page. */
export const integratedGallery = [
  { src: "/integrated-care/main-building.webp", alt: "The Keva Ayurveda main building" },
  { src: "/integrated-care/new-building.webp", alt: "A patient room with twin beds and a work desk" },
  { src: "/integrated-care/room.webp", alt: "A patient room with twin beds" },
  { src: "/integrated-care/common-area.webp", alt: "The common area and lift lobby" },
  { src: "/integrated-care/dining-area.webp", alt: "The dining area" },
] as const;

export const integratedWhy = {
  title: "Why Keva Ayurveda?",
  /**
   * The original page's lists (the ticked list from its top, its "Why Keva Ayurveda?" points and the About page's "Why Choose Keva
   * Ayurveda" tiles) grouped into six: each title and line is made of those points' own words, each point said once.
   * `icon` is a key of WHY_ICONS in components/integrated-care/why-points.tsx.
   */
  points: [
    {
      icon: "award",
      title: "Best Ayurveda Hospital",
      text: "Best Ayurveda Clinic & Hospital in Bangalore, and rated as the Best Ayurveda Hospital in India.",
    },
    {
      icon: "insurance",
      title: "Insurance Approved*",
      text: "IRDAI approved and ROHINI registered, with insurance approved by major TPAs.",
    },
    {
      icon: "doctor",
      title: "Experienced & Friendly Doctors",
      text: "Full time support from our doctors, with frequent reviews to monitor your progress.",
    },
    {
      icon: "authentic",
      title: "100% Authentic Ayurveda",
      text: "Authentic Ayurvedic treatment at the highest quality standards.",
    },
    {
      icon: "custom",
      title: "Customised, Result Based Programme",
      text: "Customised to your need and time, at an affordable price.",
    },
    {
      icon: "endToEnd",
      title: "End-To-End Services",
      text: "From online consultation to ordering Ayurveda medicine online.",
    },
  ],
} as const;

