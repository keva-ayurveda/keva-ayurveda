/*
 * Holistic Care (/holistic-care): the redesign of kevaayurveda.com/best-ayurveda-hospital-in-india, which the
 * original menu lists as "Integrated Care" (renamed Holistic Care, Keva decision, Dec 2026). The wording is the original page's, with its spelling mistakes corrected
 * and nothing added. The old address redirects here (src/content/redirects.json).
 */

export const integratedCare = {
  path: "/holistic-care",
  metaTitle: "Holistic Care: Ayurveda, Yoga and Naturopathy",
  metaDescription:
    "Keva Ayurveda's integrated approach to all diseases: Ayurveda, Yoga and Naturopathy at an NABH accredited, IRDAI approved and ROHINI registered centre in Bangalore.",
  eyebrow: "Ayurveda | Yoga | Naturopathy",
  title: "Holistic Care",
  intro: "An integrated approach to all diseases, at the best Ayurveda clinic and hospital in Bangalore.",
  image: "/hero/hero-panchakarma-wide.webp",
} as const;

/** The ticked list at the top of the original page. */
export const integratedHighlights = [
  "Best Ayurveda Clinic & Hospital in Bangalore",
  "NABH Accredited Center",
  "IRDAI Approved and ROHINI Registered",
  "Treated 1,00,000+ Patients",
  "Experienced & Friendly Doctors",
  "Insurance Approved* (Major TPAs)",
] as const;

export const integratedInsuranceNote = "*Subject to your Insurance Policy. T&C apply.";

/** The four features under the original banner. `icon` is a name from components/ui/icon.tsx. */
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

export const integratedAbout = {
  title: "About Keva Ayurveda",
  paragraphs: [
    "Keva Ayurveda is an NABH Accredited, IRDAI Approved and ROHINI registered company that began its operation in 2011 and from then has never looked back. Keva Ayurveda offers the best Ayurveda consultation and treatments to provide best in class Ayurveda services to patients. We offer vast Ayurveda treatments for Paralysis, Infertility, Parkinson, Arthritis, Osteoarthritis, Psoriasis, Eczema, PCOD, Obesity and Spondylitis, as well as rejuvenative and beauty treatments, under the guidance of qualified and experienced Ayurveda doctors. Headed by Dr. Krishna Kumar and set up with a motto to spread awareness about Ayurveda treatments, the people at Keva Ayurveda want to change the conception about Ayurveda. Headquartered in Bangalore, Karnataka, India, Keva Ayurveda has made its presence in 7 locations.",
    "NABH accreditation results in high quality of care and patient safety. Everyone gets treatment from credentialed medical staff. The rights of patients and customers are respected and protected. Keva Ayurveda has been rated as the Best Ayurveda Hospital in India, and it is also considered the Most Reliable by patients on the basis of reviews and recommendations on Practo, Lybrate, Google and other online health portals. Patients across India, Malaysia, Dubai, Singapore, Sri Lanka, USA and UK visit Keva Ayurveda, Bangalore to avail best in class Ayurveda treatments. Keva Ayurveda provides consultation and treatments for IAS officials, IFS officers and other Government officials as well. Keva Ayurveda also conducts free Ayurveda medical camps for the needy. Dr. Krishna and his team have won the Mother Teresa National Award for this service towards the community.",
  ],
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
  points: [
    "Insurance Approved* (Major TPAs)",
    "Rated as The Best Ayurveda Hospital in India",
    "Customised to your need and time",
    "Result based programme",
    "Full time support from our doctors",
    "100% Authentic Ayurvedic Treatment",
    "Frequent reviews to monitor your progress during the treatment process and, in case required, your plan will be modified based on your response to the treatment",
    "Online Consultation",
    "Order Ayurveda medicine Online",
  ],
} as const;

/** The three lists under the original's second "Explore Keva Ayurveda". An item with `href` links to its own page. */
export type IntegratedList = { title: string; items: { label: string; href?: string }[] };

export const integratedLists: IntegratedList[] = [
  {
    title: "Specialities",
    items: [
      { label: "Weight Management", href: "/weight-management" },
      { label: "Spine & Joint Care", href: "/spine-joint-care" },
      { label: "Skin Care", href: "/skin-care" },
      { label: "Panchakarma & Detoxification", href: "/panchakarma-treatment" },
      { label: "Infertility Management", href: "/infertility-management" },
      { label: "Paralysis & Parkinson Management", href: "/paralysis-management" },
      { label: "Insomnia & Stress Management", href: "/insomnia-stress-management" },
    ],
  },
  {
    title: "Additional Specialities",
    items: [
      { label: "Diabetes & Hypertension Management" },
      { label: "Cholesterol Management", href: "/cholesterol-management" },
      { label: "Psoriasis & Eczema Management" },
      { label: "Cervical & Lumbar Spondylitis" },
      { label: "Arthritis & Osteoarthritis Management" },
      { label: "PCOD, Thyroid Management" },
      { label: "Digestive Disorder Management" },
    ],
  },
  {
    title: "Rejuvenative Treatments",
    items: [
      { label: "Ayurveda Beauty Treatments" },
      { label: "Corporate Wellness Programme", href: "/treatment/corporate-wellness-programme" },
      { label: "Travellers Detox Programme", href: "/treatment/travellers-detoxification-programme" },
      { label: "Bridal & Groom Package" },
      { label: "Geriatric care Package", href: "/treatment/geriatric-care-package" },
      { label: "Authentic Kerala treatments" },
      { label: "Hair Care package", href: "/hair-care" },
    ],
  },
];

/* "Why Choose Keva Ayurveda": the six tiles are the About page's (aboutPage.why in content/home.ts), the same six on both pages. */
