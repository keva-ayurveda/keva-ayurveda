/* -------------------------------------------------------------------------- */
/*  Spotlight (/about-us): "15 Years of Growing Together"                      */
/*  Words as given by Keva in the feedback document (21 Dec 2026).             */
/* -------------------------------------------------------------------------- */

/** What a line in a year is about; picks its icon. */
export type MilestoneKind = "milestone" | "branch" | "award" | "quality" | "digital" | "access";

/** Picture on a year's stop on the winding line. */
export type JourneyIcon = "clinic" | "star" | "branch" | "trophy" | "nabh" | "medal" | "digital" | "retreat" | "network";

export type GrowthYear = {
  year: number;
  /** the year as it reads on the journey map: Keva's "Our Journey" infographic wording (short title, one line) */
  map: { title: string; summary: string; icon: JourneyIcon };
  title: string;
  /** line under the title, e.g. "New Branch: HSR Layout, Bengaluru" */
  tag?: string;
  points: { text: string; kind: MilestoneKind }[];
  image?: { src: string; alt: string; width: number; height: number };
};

export const spotlightIntro = {
  eyebrow: "15 Years of Growing Together",
  title: "From One Clinic to a Growing Ayurveda Healthcare Network",
  lead: "What began as a vision in 2011 has grown into a journey of clinical excellence, innovation, patient trust and accessible Ayurvedic healthcare.",
};

export const growthYears: GrowthYear[] = [
  {
    year: 2011,
    map: { title: "The Beginning", summary: "Keva Ayurveda starts its journey at BTM Layout, Bengaluru.", icon: "clinic" },
    title: "The Beginning",
    tag: "The roots of Keva Ayurveda",
    points: [
      { kind: "branch", text: "Keva Ayurveda begins its journey with its first centre at BTM Layout, Bengaluru." },
      { kind: "milestone", text: "Founded with a vision of making Ayurveda Authentic, Affordable and Accessible." },
      { kind: "milestone", text: "A commitment to personalised Ayurvedic healthcare and patient-centric treatment." },
    ],
  },
  {
    year: 2012,
    map: { title: "First Recognition", summary: "Gold Star Award to Dr. Krishna Kumar.", icon: "star" },
    title: "First Recognition",
    points: [
      { kind: "award", text: "Dr. Krishna Kumar receives the Gold Star Award from Global Achievers Foundation." },
      { kind: "milestone", text: "The journey of recognition begins." },
    ],
  },
  {
    year: 2013,
    map: { title: "Expanding Our Reach", summary: "New Branch: HSR Layout.", icon: "branch" },
    title: "Expanding Our Reach",
    tag: "New Branch: HSR Layout, Bengaluru",
    points: [
      { kind: "branch", text: "Expansion beyond BTM Layout." },
      { kind: "award", text: "Best Ayurveda Health Centre in Bangalore – Emerging Research Awards." },
    ],
  },
  {
    year: 2014,
    map: { title: "Growing Recognition", summary: "Best Ayurveda Clinic in Bangalore – Just Dial & Fastest Growing Ayurveda Company – Silicon Review, USA.", icon: "trophy" },
    title: "Growing Recognition",
    points: [
      { kind: "award", text: "Best Ayurveda Clinic in Bangalore – Just Dial." },
      { kind: "award", text: "Fastest Growing Ayurveda Company – Silicon Review, USA." },
    ],
  },
  {
    year: 2015,
    map: { title: "Stronger Presence", summary: "New Branch: Indiranagar.", icon: "branch" },
    title: "Strengthening Our Presence",
    tag: "New Branch: Indiranagar, Bengaluru",
    points: [
      { kind: "branch", text: "Expanding access to authentic Ayurvedic treatments." },
      { kind: "award", text: "Best Weight Loss Centre in Karnataka – Healthcare Award." },
    ],
  },
  {
    year: 2016,
    map: { title: "Clinical Excellence", summary: "Best Ayurveda Clinic – India Healthcare Awards.", icon: "trophy" },
    title: "Clinical Excellence",
    points: [
      { kind: "award", text: "Best Ayurveda Clinic – India Healthcare Awards." },
      { kind: "quality", text: "Continued focus on clinical quality and patient care." },
    ],
  },
  {
    year: 2017,
    map: { title: "A Landmark Year", summary: "New Branch: Marathahalli & 1st NABH Accreditation.", icon: "nabh" },
    title: "A Landmark Year",
    tag: "New Branch: Marathahalli, Bengaluru",
    image: { src: "/awards/ab6.webp", alt: "Keva Ayurveda is now NABH accredited", width: 500, height: 550 },
    points: [
      { kind: "quality", text: "First NABH accreditation – a major milestone in structured quality standards for Ayurveda." },
      { kind: "quality", text: "Recognised as India's first NABH-accredited Ayurveda clinic." },
      { kind: "award", text: "Regional Ayurveda Company – Times Now Award." },
      { kind: "award", text: "Best Ayurveda Company of the Year – ASSOCHAM." },
      { kind: "award", text: "Best Ayurveda BTM recognition." },
    ],
  },
  {
    year: 2018,
    map: { title: "National Recognition", summary: "Mother Teresa National Award to Dr. Krishna Kumar.", icon: "medal" },
    title: "National Recognition",
    points: [
      { kind: "award", text: "Dr. Krishna Kumar receives the Mother Teresa National Award – National Press Council of India." },
    ],
  },
  {
    year: 2019,
    map: { title: "Expanding Across Bengaluru", summary: "New Branch: Whitefield.", icon: "branch" },
    title: "Expanding Across Bengaluru",
    tag: "New Branch: Whitefield, Bengaluru",
    points: [
      { kind: "award", text: "Best Ayurveda Entrepreneur – Dr. Krishna Kumar, Business Excellence Awards." },
      { kind: "award", text: "Best NABH Ayurveda Company of the Year – Zee Business Awards." },
    ],
  },
  {
    year: 2020,
    map: { title: "Taking Ayurveda Digital", summary: "Care.fit Partnership & Launch of Online Pharmacy.", icon: "digital" },
    title: "Taking Ayurveda Digital",
    tag: "Digital Healthcare Expansion",
    points: [
      { kind: "digital", text: "Partnership with Care.fit to manage online consultations across India during COVID-19." },
      { kind: "digital", text: "Online consultation services help patients access Ayurvedic doctors remotely." },
      { kind: "digital", text: "Launch of Keva Ayurveda Online Pharmacy." },
      { kind: "digital", text: "Online consultations combined with online medicine ordering and delivery, extending access beyond geographical boundaries." },
      { kind: "award", text: "Top Rated Doctors – Practo." },
    ],
  },
  {
    year: 2021,
    map: { title: "Growing Our Network", summary: "New Branch: JP Nagar.", icon: "branch" },
    title: "Growing Our Healthcare Network",
    tag: "New Branch: JP Nagar, Bengaluru",
    points: [
      { kind: "award", text: "Best Ayurveda Hospital in Bangalore – BangaloreBest.com." },
      { kind: "award", text: "Best Ayurveda of 2021 – Three Best Rated." },
      { kind: "milestone", text: "Continued expansion of patient-centred treatment services." },
    ],
  },
  {
    year: 2022,
    map: { title: "Reaffirming Quality", summary: "2nd NABH Accreditation.", icon: "nabh" },
    title: "Reaffirming Quality Standards",
    image: { src: "/awards/ab2.webp", alt: "Receiving the Best Ayurveda Hospital & Clinic award at Karnataka Business Awards 2022", width: 500, height: 550 },
    points: [
      { kind: "quality", text: "Second NABH accreditation." },
      { kind: "award", text: "Best Ayurveda Hospital & Clinic – Karnataka Business Awards." },
      { kind: "award", text: "Digital Transformer Award – Tally MSME Honours." },
    ],
  },
  {
    year: 2023,
    map: { title: "Building Greater Trust", summary: "Best Business of 2023 in Ayurveda – Three Best Rated.", icon: "star" },
    title: "Building Greater Trust",
    points: [
      { kind: "award", text: "Best Business of 2023 in Ayurveda – Three Best Rated." },
      { kind: "milestone", text: "Continued growth in patient trust and recognition." },
    ],
  },
  {
    year: 2024,
    map: { title: "A New Dimension", summary: "Hesaraghatta – 50 Rooms & Balkatmane – 8 Cottages Ayurveda Retreat.", icon: "retreat" },
    title: "A New Dimension in Ayurveda",
    tag: "Expanding into Integrated Ayurveda Facilities",
    points: [
      { kind: "branch", text: "Hesaraghatta: Development of a 50-room Ayurveda healthcare facility." },
      { kind: "branch", text: "Balkatmane: Introduction of an Ayurveda retreat with 8 cottages." },
      { kind: "access", text: "Ayurveda treatments become eligible for insurance reimbursement, subject to applicable policy conditions." },
      { kind: "award", text: "Best Ayurveda Clinic & Hospital in Bangalore – Three Best Rated." },
    ],
  },
  {
    year: 2025,
    map: { title: "Continued Recognition", summary: "Best Ayurveda Clinic & Hospital in Bangalore – Three Best Rated.", icon: "trophy" },
    title: "Continued Recognition",
    points: [
      { kind: "award", text: "Best Ayurveda Clinic & Hospital in Bangalore – Three Best Rated." },
      { kind: "milestone", text: "Strengthening the Keva healthcare network and patient experience." },
    ],
  },
  {
    year: 2026,
    map: { title: "Growing Beyond Bengaluru", summary: "New Branch: Nagpur, Maharashtra | 3rd NABH Accreditation | GIC Insurance Empanelment – Cashless & Reimbursement Facilities.", icon: "network" },
    title: "Growing Beyond Bengaluru",
    tag: "New Branch: Nagpur, Maharashtra",
    image: { src: "/awards/award26.webp", alt: "General Insurance Council empanelled hospital award", width: 500, height: 500 },
    points: [
      { kind: "branch", text: "Expansion of Keva Ayurveda into Maharashtra." },
      { kind: "quality", text: "Third NABH accreditation." },
      { kind: "access", text: "GIC insurance empanelment." },
      { kind: "access", text: "Cashless and reimbursement healthcare facilities through applicable insurance arrangements." },
      { kind: "milestone", text: "Taking accessible Ayurveda to more patients and families." },
    ],
  },
];

/* -------------------------------------------------------------------------- */
/*  The spotlight page around the years: hero, ratings, chapters, tree, close  */
/* -------------------------------------------------------------------------- */

/** The two bookends of the story, as the hero shows them. */
export const spotlightHero = {
  eyebrow: spotlightIntro.eyebrow,
  title: spotlightIntro.title,
  lead: spotlightIntro.lead,
  from: { year: 2011, label: "Our Beginning", detail: "One clinic at BTM Layout, Bengaluru" },
  to: { year: 2026, label: "Our Growing Network", detail: "Nine centres across Karnataka and Maharashtra" },
  vision: "Authentic. Affordable. Accessible.",
} as const;

/** Patient ratings, as displayed on each platform (the counts move as new reviews arrive). */
export const spotlightRatings = {
  title: "Rated by the patients we treat",
  note: "Ratings and counts as displayed on each platform; they change as new reviews arrive.",
  items: [
    { platform: "Practo", rating: 4.8, count: 4112 },
    { platform: "Google", rating: 4.5, count: 1408 },
    { platform: "Lybrate", rating: 4.3, count: 900 },
  ],
} as const;

/** The years read in four chapters; each covers a run of `growthYears`. */
export type GrowthChapter = {
  id: string;
  title: string;
  from: number;
  to: number;
  summary: string;
};

export const growthChapters: GrowthChapter[] = [
  {
    id: "roots",
    title: "Putting down roots",
    from: 2011,
    to: 2016,
    summary: "One clinic at BTM Layout becomes three centres across Bengaluru, and the first awards arrive.",
  },
  {
    id: "standard",
    title: "Raising the standard",
    from: 2017,
    to: 2019,
    summary: "The first NABH accreditation, two more centres, and national recognition for Dr. Krishna Kumar.",
  },
  {
    id: "anywhere",
    title: "Ayurveda, anywhere",
    from: 2020,
    to: 2023,
    summary: "Online consultations and the online pharmacy take Keva beyond its clinics; a second NABH accreditation follows.",
  },
  {
    id: "beyond",
    title: "Growing beyond Bengaluru",
    from: 2024,
    to: 2026,
    summary: "A 50-room facility, a retreat in the hills, insurance cover for Ayurveda, and a first centre outside Karnataka.",
  },
];

/** The years of a chapter, in order. */
export const yearsOf = (chapter: GrowthChapter): GrowthYear[] => growthYears.filter((y) => y.year >= chapter.from && y.year <= chapter.to);

/** The growth tree: five branches that run through the fifteen years. */
export type GrowthBranch = {
  id: string;
  title: string;
  years: string;
  text: string;
  kind: MilestoneKind;
  /** The centres in the order they opened (the first branch only). */
  stops?: readonly string[];
};

export const growthTree = {
  eyebrow: "The Keva growth tree",
  title: "Five branches. One vision.",
  span: "2011 → 2026",
  lead: "Fifteen years read as one tree: every centre, accreditation, digital service and award grows from the same root, a vision of Ayurveda that is authentic, affordable and accessible.",
} as const;

export const growthBranches: GrowthBranch[] = [
  {
    id: "presence",
    title: "Growing our presence",
    years: "2011 – 2026",
    kind: "branch",
    text: "From one clinic to nine centres, including a 50-room facility at Hesaraghatta and a retreat at Balkatmane.",
    stops: ["BTM Layout", "HSR Layout", "Indiranagar", "Marathahalli", "Whitefield", "JP Nagar", "Hesaraghatta", "Balkatmane", "Nagpur"],
  },
  {
    id: "quality",
    title: "Clinical excellence",
    years: "2017 · 2022 · 2026",
    kind: "quality",
    text: "First, second and third NABH accreditations, reflecting a continued commitment to healthcare quality standards.",
  },
  {
    id: "digital",
    title: "Digital Ayurveda",
    years: "2020 onwards",
    kind: "digital",
    text: "The Care.fit partnership, online consultations across India, the Keva Ayurveda Online Pharmacy and medicine delivery.",
  },
  {
    id: "access",
    title: "Making Ayurveda accessible",
    years: "2024 onwards",
    kind: "access",
    text: "Insurance reimbursement eligibility for Ayurveda treatments, then GIC empanelment with cashless and reimbursement facilities in 2026, subject to policy terms.",
  },
  {
    id: "awards",
    title: "Awards and recognition",
    years: "2012 – 2025",
    kind: "award",
    text: "National and regional awards, healthcare recognitions, business excellence awards and patient-rating recognitions.",
  },
];

/** The close of the story, under the tree. */
export const spotlightClosing = {
  title: "Our vision continues",
  line: "Authentic. Affordable. Accessible.",
  text: "Continuing our mission to make Ayurveda accessible to more patients and families, in every centre and online.",
  primary: { label: "Book a consultation", href: "/book-consultation" },
  secondary: { label: "Find a centre", href: "/locations" },
} as const;

/** Counts the hero quotes, read from the years above so they can never disagree with the story. */
export function spotlightStats() {
  const points = growthYears.flatMap((y) => y.points);
  return {
    years: growthYears[growthYears.length - 1]!.year - growthYears[0]!.year,
    centres: growthBranches.find((b) => b.id === "presence")?.stops?.length ?? 0,
    nabh: points.filter((p) => /NABH accreditation/i.test(p.text)).length,
    awards: points.filter((p) => p.kind === "award").length,
  };
}

/** What happened in a year, for the hero's year ruler: a centre opened, an accreditation, an award. */
export function yearMarks(y: GrowthYear): { centre: boolean; nabh: boolean; award: boolean } {
  const stops = growthBranches.find((b) => b.id === "presence")?.stops ?? [];
  return {
    centre: !!y.tag?.startsWith("New Branch") || y.points.some((p) => p.kind === "branch" && stops.some((s) => p.text.includes(s))),
    nabh: y.points.some((p) => /NABH accreditation/i.test(p.text)),
    award: y.points.some((p) => p.kind === "award"),
  };
}
