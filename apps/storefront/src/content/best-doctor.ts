import type { SeoPage } from "@/lib/page-seo";

/*
 * "Best Ayurveda Doctor in Bangalore" (/best-ayurveda-doctor-in-bangalore), at the WordPress page's own address. It is
 * a Google Ads landing page: the trust points first, then the doctors, the conditions they treat, the reasons to
 * choose Keva and what patients say. The wording is the live page's (kevaayurveda.com/best-ayurveda-doctor-in-bangalore/,
 * Dec 2026), tidied for capitals and spelling, with nothing added. The doctors' details, ratings and reviews are the
 * site's own (content/home.ts), which are newer than the live page's.
 */

/** Head tags mirror the live page: its title and dates. The live page has no meta description; this one is ours, from its own points. */
export const bestDoctorSeo: SeoPage = {
  path: "/best-ayurveda-doctor-in-bangalore",
  title: "Best Ayurveda Doctor in Bangalore",
  seoTitle: "Best Ayurveda Doctor in Bangalore - Keva Ayurveda",
  description:
    "Consult experienced Ayurveda doctors at Keva Ayurveda, Bangalore: an NABH accredited, IRDAI approved and ROHINI registered centre that has treated 1,00,000+ patients.",
  publishedAt: "2022-04-21T02:42:19+00:00",
  modifiedAt: "2025-06-23T07:57:37+00:00",
};

export const bestDoctor = {
  eyebrow: "Keva Ayurveda, Bangalore",
  title: "Best Ayurveda Doctor in Bangalore",
  intro: "All consultations and treatments are performed under the guidance of qualified and experienced Ayurveda doctors and Panchakarma therapists.",
  /**
   * From the ticked list at the top of the live page. Its other points are shown once elsewhere on this page: the
   * ratings beside these, NABH / IRDAI / ROHINI as seals under the banner, the patient count in the figures bar.
   */
  points: ["Best Ayurveda Clinic & Hospital in Bangalore", "Experienced & Friendly Doctors", "Insurance Approved* (Major TPAs)"],
  insuranceNote: "*Subject to your Insurance Policy. T&C apply.",
  book: "Book an appointment",
  /** Names (content/home.ts) of the doctors the live page presents, in its order. */
  doctorNames: ["Dr. Krishna Kumar", "Dr. Deepika", "Dr. Geetika Thakur"],
  doctors: {
    title: "Our Doctors",
    all: "View all doctors",
  },
  conditions: {
    title: "Consult Us for",
    /**
     * The live page's list, each condition once, sorted into six groups so it can be scanned. The conditions are the
     * live page's own words; the group names are ours. `icon` is a key of PATHS in components/best-doctor/condition-icons.tsx.
     */
    groups: [
      { icon: "skin", title: "Skin & Hair", items: ["Acne & Scars", "Eczema, Urticaria & Dermatitis", "Vitiligo & Skin Allergies", "Hairfall & Dandruff"] },
      { icon: "joints", title: "Joints & Spine", items: ["Arthritis & Osteoarthritis", "Neck Pain & Back Pain", "Slip Disc & Spondylitis", "Sciatica"] },
      { icon: "digestion", title: "Digestive Health", items: ["Acidity, Gastritis & H Pylori", "IBS & Constipation", "Piles, Fissure, Fistula"] },
      { icon: "lifestyle", title: "Lifestyle Disorders", items: ["Diabetes & Hypertension Management", "Cholesterol Management", "Weight Management"] },
      { icon: "reproductive", title: "Women's & Men's Health", items: ["PCOD & Endometriosis", "PE & ED", "UTI, Kidney & Gall Stones"] },
      { icon: "mind", title: "Mind, Nerves & Breathing", items: ["Anxiety & Stress", "Headache & Migraine", "Parkinson & Paralysis", "Allergy & Sinusitis"] },
    ],
    ask: "Ask our doctors",
    askNote: "Not sure where your concern fits? Tell us and a doctor will guide you.",
  },
  why: {
    title: "Why Keva Ayurveda?",
    /** The live page's "Why Keva Ayurveda?" points, grouped into six. `icon` is a key of WHY_ICONS in components/integrated-care/why-points.tsx. */
    points: [
      { icon: "award", title: "Best Ayurveda Hospital in India", text: "Rated as the Best Ayurveda Hospital in India, at an NABH accredited centre." },
      { icon: "insurance", title: "Insurance Approved*", text: "IRDAI approved and ROHINI registered, with insurance approved by major TPAs." },
      { icon: "custom", title: "Customised to Your Need and Time", text: "A result based programme, planned around you." },
      { icon: "doctor", title: "Full Time Support From Our Doctors", text: "Frequent reviews to monitor your progress; your plan is modified based on your response to the treatment." },
      { icon: "authentic", title: "100% Authentic Ayurvedic Treatment", text: "Performed by experienced Ayurveda doctors and Panchakarma therapists." },
      { icon: "endToEnd", title: "Online Consultation & Medicines", text: "Consult online and order Ayurveda medicine online, delivered across India." },
    ],
  },
  reviews: {
    title: "What our patients say",
    stories: "Read healing stories by speciality",
    videos: "Testimonial Diaries",
  },
  about: {
    title: "About Keva Ayurveda",
    text: "Keva Ayurveda is India's first NABH Accredited Ayurveda Company offering a one-stop Ayurveda solution: in-clinic consultation, online consultation, Ayurveda treatments in OP (outpatient) and IP (in-patient), Ayurveda pharmacy, online delivery of medicines across India, homecare services for the elderly, corporate wellness programmes, complete women care, Yoga and more.",
    cta: { label: "Know more", href: "/about-us" },
  },
} as const;
