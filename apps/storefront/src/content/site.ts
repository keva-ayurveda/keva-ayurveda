import type { Clinic, MapLink, NavGroup, NavLink } from "@/types";
import { diseaseLinks, diseasePath } from "@/content/disease-links";

const YOGA_URL = "https://aurevayoga.com/kevaayurveda";

export const site = {
  name: "Keva Ayurveda",
  tagline: "Authentic, Affordable, Accessible Ayurveda for All",
  url: "https://www.kevaayurveda.com",
  description:
    "India's first NABH-accredited Ayurveda company. Consultations, Panchakarma, women's care, pharmacy and insurance-supported treatment across Bengaluru and Mysore.",
  hours: "8:00 AM – 8:00 PM · All days",
  address: "#28, 5th Cross, 35th Main, BTM 2nd Stage, Bengaluru – 560068",
  email: "info@kevaayurveda.com",
  phone: { consult: "+91 8050080058", treatment: "+91 8050056033" },
  whatsapp: { delivery: "+91 9071208079", deliveryLink: "https://wa.me/919071208079" },
  youtube: "https://www.youtube.com/channel/UCBdIflvPYc4fmk7wXO6X6rA",
  /** Social profiles shown in the footer; an empty string hides that icon until the real URL is added. */
  social: { facebook: "", instagram: "https://www.instagram.com/kevaayurveda/", twitter: "", youtube: "https://www.youtube.com/channel/UCBdIflvPYc4fmk7wXO6X6rA" },
  youtubeVideos: "https://www.youtube.com/@kevaayurveda6054/videos",
  yoga: YOGA_URL,
  /** Who delivers the yoga courses Keva sells: the partner's own site, opened in a new tab. */
  yogaProvider: { name: "Aureva Yoga", url: YOGA_URL },
  /** Where yoga lives on this site once the `yoga_courses` flag is on; until then the nav uses `yoga` above. */
  yogaPath: "/yoga",
  /** Keva online store. PLACEHOLDER address: replace with the real store URL. */
  store: "https://store.kevaayurveda.com",
  /** Blog. `author` and `siteDescription` go into each post's structured data, as on the WordPress site. */
  blog: { author: "KevaTeam", siteDescription: "Best Ayurveda Clinic in Bangalore" },
  about:
    "Keva Ayurveda began its operation in 2011 with a vision to provide Authentic, Affordable & Accessible Ayurveda for all. Keva Ayurveda has been rated as The Best Ayurveda Clinic & Hospital in Bangalore and also considered as the most reliable on the basis of reviews and recommendations on Practo, Lybrate, Google, and other online health portals. Patients across India, Malaysia, Dubai, Singapore, Sri Lanka, USA, UK, Europe, visit Keva Ayurveda, Bangalore to avail best in class Ayurveda treatments.",
} as const;

export const tel = (n: string) => `tel:${n.replace(/[^+\d]/g, "")}`;

/** Same WhatsApp appointment link the original site uses. */
export const ctaHref = "https://api.whatsapp.com/send?phone=918050080058&text=Hello";

/** A WhatsApp chat with Keva's number, the message filled in: where an enquiry button goes when the popup is off. */
export const whatsappHref = (message: string) => `https://api.whatsapp.com/send?phone=918050080058&text=${encodeURIComponent(message)}`;

/** The Book your consultation page (client module, see CONSULTATION.md). */
export const bookingHref = "/book-consultation";

export const specialityLinks: NavLink[] = [
  { label: "Weight Management", href: "/weight-management" },
  { label: "Spine & Joint Care", href: "/spine-joint-care" },
  { label: "Panchakarma Treatment", href: "/panchakarma-treatment" },
  { label: "Skin Care", href: "/skin-care" },
  { label: "Insomnia & Stress Management", href: "/insomnia-stress-management" },
  { label: "Cholesterol Management", href: "/cholesterol-management" },
  { label: "Infertility Management", href: "/infertility-management" },
  { label: "Hair Care", href: "/hair-care" },
  { label: "Paralysis Management", href: "/paralysis-management" },
  { label: "Parkinson Management", href: "/parkinson-management" },
  { label: "Women Care", href: "/women-care" },
  { label: "Piles Treatment", href: "/piles-ayurveda-treatment" },
];

/** Every disease that has its own page, A to Z (content/disease-links). */
const conditionLinks: NavLink[] = diseaseLinks.map((d) => ({ label: d.label, href: diseasePath(d.slug) }));

/** label -> the treatment's own page, /treatment/<id> (ids as in src/content/treatments). */
const treatmentPages = (links: [label: string, id: string][]): NavLink[] =>
  links.map(([label, id]) => ({ label, href: `/treatment/${id}` }));

const treatmentLinks: NavLink[] = treatmentPages([
  ["Akshi Sekam", "akshi-sekam"],
  ["Abhyangam and Swedam", "abhyangam-swedam"],
  ["Basthi (Colon Therapy)", "basthi"],
  ["Choorna Swedam", "choorna-swedam"],
  ["Greeva Basthi (For neck pain)", "greeva-basthi"],
  ["Janu Vasthi", "janu-vasthi"],
  ["Kati Basti", "kati-basti"],
  ["Ksheeradhara", "ksheeradhara"],
  ["Nasyam", "nasyam"],
  ["Netra Tarpanam", "netra-tarpanam"],
  ["Njavarakizhi / Navaralepam", "najavarakizhi"],
  ["Paadabhyagam", "paadabhyagam"],
  ["Patrapotala Swedam", "patrapotala-swedam"],
  ["Pichu (for pain relief)", "pichu"],
  ["Pizhichil", "pizhichil"],
  ["Shiroabhyangam", "shiroabhyangam"],
  ["Shirolepam", "shirolepam"],
  ["Shirodhara", "shirodhara"],
  ["Takradhara", "takradhara"],
  ["Thalapothichil", "thalapothichil"],
  ["Udwartana (for weight loss)", "udwartana"],
]);

const specialTreatmentLinks: NavLink[] = treatmentPages([
  ["Tejomayi Therapy", "tejomayi-therapy"],
  ["Ayurvardhini Therapy", "ayurvardhini-therapy"],
  ["Sandhirujahara Therapy", "sandhirujahara-therapy"],
  ["Pre & Post Natal Care", "pre-post-natal-care"],
  ["Corporate wellness Programme", "corporate-wellness-programme"],
  ["Traveller’s detoxification Programme", "travellers-detoxification-programme"],
  ["Nirvana Therapy", "nirvana-therapy"],
  ["De-stress package", "de-stress-package"],
  ["One Day Post delivery package", "one-day-post-delivery-package"],
  ["Geriatric care package", "geriatric-care-package"],
]);

const YOGA_LABEL = "Yoga";
/** The menu entry the shop link is placed just before. */
export const BLOG_LABEL = "Blog";

export const mainNav: NavGroup[] = [
  {
    label: "Ayurveda",
    // no page of its own: the tab only opens its menu (header.tsx renders it as a button). `href` is used only to match the current page.
    href: "/ayurveda-treatments",
    // Each section is a row; pointing at one opens its full list in a second panel.
    flyout: true,
    groups: [
      {
        title: "Diseases",
        items: conditionLinks,
        more: { label: "View all diseases", href: "/diseases" },
      },
      // Every treatment, each on its own page. The list page (/treatment) is not linked from the menu.
      { title: "Treatments", items: [...treatmentLinks, ...specialTreatmentLinks] },
      // Holistic Care: the redesign of the original /best-ayurveda-hospital-in-india page (content/integrated-care.ts).
      { title: "Holistic Care", items: [{ label: "Holistic Care", href: "/holistic-care" }] },
    ],
  },
  { label: "Insurance", href: "/medical-insurance" },
  { label: "Our Doctors", href: "/doctors" },
  // "Spotlight" is the About Us page under its menu name (Keva decision, Dec 2026); the address is unchanged.
  { label: "Spotlight", href: "/about-us" },
  // With the shop on, "Shop" is placed here, before Blog (components/layout/header.tsx).
  { label: BLOG_LABEL, href: "/blog" },
  { label: YOGA_LABEL, href: site.yoga, external: true },
];

export const footerNav: { title: string; links: NavLink[] }[] = [
  {
    title: "Quick Links",
    links: [
      { label: "Covid 19", href: "/covid-19" },
      { label: "Insurance", href: "/medical-insurance" },
      { label: "Franchise", href: "/best-franchisee-in-india" },
      { label: "Spotlight", href: "/about-us" },
      { label: "Contact Us", href: "/contact-us" },
      { label: "FAQs", href: "/faqs" },
      { label: "Healing Stories", href: "/testimonials" },
      { label: "Blogs", href: "/blog" },
      { label: "Home Care", href: "/home-care-services" },
      { label: "Balkatmane Retreat", href: "/keva-ayurveda-balkatmane-ayurveda-retreat-udupi" },
      { label: "Disclaimer", href: "/disclaimer" },
      { label: "Terms & Privacy Policy", href: "/terms-privacy-policy" },
    ],
  },
  {
    title: "Specialities",
    links: [
      { label: "Holistic Care", href: "/holistic-care" },
      { label: "Additional Specialities", href: "/additional-specialities" },
      { label: "Ayurveda Beauty Treatments", href: "/ayurveda-facials-details" },
      { label: "Rejuvenative Treatments", href: "/rejuvenative-treatments-details" },
      { label: "Special Treatments", href: "/special-ayurveda-treatments" },
    ],
  },
];

export const clinics: Clinic[] = [
  { name: "Bangalore - BTM Layout", area: "Head Office" },
  { name: "Bangalore - HSR Layout", area: "Bengaluru" },
  { name: "Bangalore - Indiranagar", area: "Bengaluru" },
  { name: "Bangalore - Marathahalli", area: "Bengaluru" },
  { name: "Bangalore - Whitefield / ITPL", area: "Bengaluru" },
  { name: "Bangalore - JP Nagar", area: "Bengaluru" },
  { name: "Bangalore - Nagarbhavi", area: "Bengaluru" },
  { name: "Mysore", area: "Karnataka" },
  { name: "Online Consultation", area: "Anywhere in India" },
];

/** A Google Maps search link; each query below was checked to open that branch's own listing, not a list of results. */
const maps = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

/**
 * The footer's branch list: the branches the client listed (Dec 2026), in their order, each linking to its Google Maps
 * listing. Separate from `clinics`, which is the booking form's clinic list.
 */
export const footerBranches: MapLink[] = [
  { name: "Bangalore - BTM Layout", mapsUrl: maps("Keva Ayurveda BTM Layout Bengaluru") },
  { name: "Bangalore - HSR Layout", mapsUrl: maps("Keva Ayurveda HSR Layout Bengaluru") },
  { name: "Bangalore - Indiranagar", mapsUrl: maps("Keva Ayurveda Indiranagar Bengaluru") },
  { name: "Bangalore - JP Nagar", mapsUrl: maps("Keva Ayurveda JP Nagar Bengaluru") },
  { name: "Bangalore - Whitefield", mapsUrl: maps("Keva Ayurveda Whitefield Bengaluru") },
  { name: "Bangalore - Marathahalli", mapsUrl: maps("Keva Ayurveda Marathahalli Bengaluru") },
  { name: "Nagpur", mapsUrl: maps("Keva Ayurveda Nagpur") },
];

/** The main nav; with the yoga module on, the Yoga item is an internal link instead of the old external one. */
export function navFor(yogaEnabled: boolean): NavGroup[] {
  if (!yogaEnabled) return mainNav;
  return mainNav.map((item) => (item.label === YOGA_LABEL ? { label: item.label, href: site.yogaPath } : item));
}
