/* -------------------------------------------------------------------------- */
/*  Spotlight (/about-us): "15 Years of Growing Together"                      */
/*  Words as given by Keva in the feedback document (21 Dec 2026).             */
/* -------------------------------------------------------------------------- */

/** What a line in a year is about; picks its icon. */
export type MilestoneKind = "milestone" | "branch" | "award" | "quality" | "digital" | "access";

/** A closer picture for one line, where its kind's icon would be vague or repeat down the list. */
export type PointIcon =
  | "vision" | "care" | "star" | "medal" | "partnership" | "video" | "pharmacy" | "delivery"
  | "people" | "facility" | "retreat" | "network" | "cashless";

/** Picture on a year's stop on the winding line. */
export type JourneyIcon = "clinic" | "star" | "branch" | "trophy" | "nabh" | "medal" | "digital" | "retreat" | "network";

export type GrowthYear = {
  year: number;
  /** the year as it reads on the journey map: Keva's "Our Journey" infographic wording (short title, one line) */
  map: { title: string; summary: string; icon: JourneyIcon };
  title: string;
  /** line under the title, e.g. "New Branch: HSR Layout, Bengaluru" */
  tag?: string;
  points: { text: string; kind: MilestoneKind; icon?: PointIcon }[];
  /**
   * The pictures beside the year: one photo, a set of three (first one large), or "team" for the doctors' group
   * portrait. Real Keva photos only. A year without one leaves this empty and shows its award in a laurel instead.
   */
  photos: readonly GrowthPhoto[] | "team";
  /** what the laurel says when the year has no photo */
  honour?: { title: string; by: string };
  /** a real print laid over the photo: an award ceremony, a newspaper cutting, an accreditation mark */
  prints?: readonly GrowthPhoto[];
  /** what the photo shows. Only for real Keva places and people; mood photos carry no caption. */
  caption?: string;
};

export type GrowthPhoto = {
  src: string;
  /** empty for a mood photo, which adds nothing for a screen reader */
  alt: string;
  /** object-position, when the subject is off centre */
  position?: string;
  /** a transparent cut-out (a doctor's portrait), stood on a plain ground instead of filling the frame */
  cutout?: boolean;
  /** a clipping, trophy or mark: shown whole in a white mount instead of filling the frame */
  mount?: boolean;
  /** a print that is wider than tall */
  wide?: boolean;
};

export const spotlightIntro = {
  eyebrow: "15 Years of Growing Together",
  title: "From One Clinic to a Growing Ayurveda Healthcare Network",
  lead: "What began as a vision in 2011 has grown into a journey of clinical excellence, innovation, patient trust and accessible Ayurvedic healthcare.",
};

export const growthYears: GrowthYear[] = [
  {
    year: 2011,
    photos: [{ src: "/doctors/panel/p27.webp", alt: "Dr. Krishna Kumar", cutout: true }],
    caption: "Dr. Krishna Kumar, founder of Keva Ayurveda",
    map: { title: "The Beginning", summary: "Keva Ayurveda starts its journey at BTM Layout, Bengaluru.", icon: "clinic" },
    title: "The Beginning",
    tag: "The roots of Keva Ayurveda",
    points: [
      { kind: "branch", text: "Keva Ayurveda begins its journey with its first centre at BTM Layout, Bengaluru." },
      { kind: "milestone", icon: "vision", text: "Founded with a vision of making Ayurveda Authentic, Affordable and Accessible." },
      { kind: "milestone", icon: "care", text: "A commitment to personalised Ayurvedic healthcare and patient-centric treatment." },
    ],
  },
  {
    year: 2012,
    photos: [],
    honour: { title: "Gold Star Award to Dr. Krishna Kumar", by: "Global Achievers Foundation" },
    map: { title: "First Recognition", summary: "Gold Star Award to Dr. Krishna Kumar.", icon: "star" },
    title: "First Recognition",
    points: [
      { kind: "award", text: "Dr. Krishna Kumar receives the Gold Star Award from Global Achievers Foundation." },
      { kind: "milestone", icon: "star", text: "The journey of recognition begins." },
    ],
  },
  {
    year: 2013,
    photos: [{ src: "/integrated-care/common-area.webp", alt: "The common area and lift lobby at Keva Ayurveda", position: "15% 50%" }],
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
    photos: [],
    honour: { title: "Best Ayurveda Clinic in Bangalore", by: "Just Dial" },
    map: { title: "Growing Recognition", summary: "Best Ayurveda Clinic in Bangalore – Just Dial & Fastest Growing Ayurveda Company – Silicon Review, USA.", icon: "trophy" },
    title: "Growing Recognition",
    points: [
      { kind: "award", text: "Best Ayurveda Clinic in Bangalore – Just Dial." },
      { kind: "award", text: "Fastest Growing Ayurveda Company – Silicon Review, USA." },
    ],
  },
  {
    year: 2015,
    photos: [],
    honour: { title: "Best Weight Loss Centre in Karnataka", by: "Healthcare Award" },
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
    photos: [],
    honour: { title: "Best Ayurveda Clinic", by: "India Healthcare Awards" },
    map: { title: "Clinical Excellence", summary: "Best Ayurveda Clinic – India Healthcare Awards.", icon: "trophy" },
    title: "Clinical Excellence",
    points: [
      { kind: "award", text: "Best Ayurveda Clinic – India Healthcare Awards." },
      { kind: "quality", icon: "care", text: "Continued focus on clinical quality and patient care." },
    ],
  },
  {
    year: 2017,
    photos: [{ src: "/accreditations/nabh.webp", alt: "The NABH accreditation mark", mount: true }],
    map: { title: "A Landmark Year", summary: "New Branch: Marathahalli & 1st NABH Accreditation.", icon: "nabh" },
    title: "A Landmark Year",
    tag: "New Branch: Marathahalli, Bengaluru",
    points: [
      { kind: "quality", text: "First NABH accreditation – a major milestone in structured quality standards for Ayurveda." },
      { kind: "quality", icon: "medal", text: "Recognised as India's first NABH-accredited Ayurveda clinic." },
      { kind: "award", text: "Regional Ayurveda Company – Times Now Award." },
      { kind: "award", text: "Best Ayurveda Company of the Year – ASSOCHAM." },
      { kind: "award", text: "Best Ayurveda BTM recognition." },
    ],
  },
  {
    year: 2018,
    photos: [{ src: "/doctors/panel/p27.webp", alt: "Dr. Krishna Kumar", cutout: true }],
    caption: "Dr. Krishna Kumar, founder of Keva Ayurveda",
    map: { title: "National Recognition", summary: "Mother Teresa National Award to Dr. Krishna Kumar.", icon: "medal" },
    title: "National Recognition",
    points: [
      { kind: "award", text: "Dr. Krishna Kumar receives the Mother Teresa National Award – National Press Council of India." },
    ],
  },
  {
    year: 2019,
    photos: [],
    honour: { title: "Best NABH Ayurveda Company of the Year", by: "Zee Business Awards" },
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
    photos: "team",
    caption: "Dr. Krishna Kumar and the Keva Ayurveda doctors",
    map: { title: "Taking Ayurveda Digital", summary: "Care.fit Partnership & Launch of Online Pharmacy.", icon: "digital" },
    title: "Taking Ayurveda Digital",
    tag: "Digital Healthcare Expansion",
    points: [
      { kind: "digital", icon: "partnership", text: "Partnership with Care.fit to manage online consultations across India during COVID-19." },
      { kind: "digital", icon: "video", text: "Online consultation services help patients access Ayurvedic doctors remotely." },
      { kind: "digital", icon: "pharmacy", text: "Launch of Keva Ayurveda Online Pharmacy." },
      { kind: "digital", icon: "delivery", text: "Online consultations combined with online medicine ordering and delivery, extending access beyond geographical boundaries." },
      { kind: "award", icon: "star", text: "Top Rated Doctors – Practo." },
    ],
  },
  {
    year: 2021,
    photos: [],
    honour: { title: "Best Ayurveda Hospital in Bangalore", by: "BangaloreBest.com" },
    map: { title: "Growing Our Network", summary: "New Branch: JP Nagar.", icon: "branch" },
    title: "Growing Our Healthcare Network",
    tag: "New Branch: JP Nagar, Bengaluru",
    points: [
      { kind: "award", text: "Best Ayurveda Hospital in Bangalore – BangaloreBest.com." },
      { kind: "award", text: "Best Ayurveda of 2021 – Three Best Rated." },
      { kind: "milestone", icon: "care", text: "Continued expansion of patient-centred treatment services." },
    ],
  },
  {
    year: 2022,
    photos: [{ src: "/spotlight/karnataka-business-awards-2022.webp", alt: "Receiving the Best Ayurveda Hospital & Clinic award on stage at the Karnataka Business Awards 2022", position: "50% 100%" }],
    prints: [{ src: "/spotlight/digital-transformer-2022.webp", alt: "Receiving the Digital Transformer award, June 2022" }],
    caption: "Karnataka Business Awards and Tally MSME Honours, 2022",
    map: { title: "Reaffirming Quality", summary: "2nd NABH Accreditation.", icon: "nabh" },
    title: "Reaffirming Quality Standards",
    points: [
      { kind: "quality", text: "Second NABH accreditation." },
      { kind: "award", text: "Best Ayurveda Hospital & Clinic – Karnataka Business Awards." },
      { kind: "award", text: "Digital Transformer Award – Tally MSME Honours." },
    ],
  },
  {
    year: 2023,
    photos: [{ src: "/spotlight/kannada-prabha-2023.webp", alt: "Kannada Prabha newspaper report on the India Achiever’s Award", mount: true }],
    caption: "Kannada Prabha on the India Achiever’s Award, November 2023",
    map: { title: "Building Greater Trust", summary: "Best Business of 2023 in Ayurveda – Three Best Rated.", icon: "star" },
    title: "Building Greater Trust",
    points: [
      { kind: "award", text: "Best Business of 2023 in Ayurveda – Three Best Rated." },
      { kind: "milestone", icon: "people", text: "Continued growth in patient trust and recognition." },
    ],
  },
  {
    year: 2024,
    photos: [
      { src: "/retreat/bm24.jpg", alt: "Traditional tiled-roof building at Balkatmane" },
      { src: "/retreat/bm-5.jpg", alt: "Lawn in front of the retreat building" },
      { src: "/retreat/bm-3.jpg", alt: "The pillared veranda at Balkatmane" },
    ],
    prints: [{ src: "/spotlight/ayush-national-health-awards.webp", alt: "Receiving the Excellence in Panchakarma Award at the AYUSH National Health Awards", wide: true }],
    caption: "The Balkatmane retreat, Udupi, and the AYUSH National Health Awards",
    map: { title: "A New Dimension", summary: "Hesaraghatta – 50 Rooms & Balkatmane – 8 Cottages Ayurveda Retreat.", icon: "retreat" },
    title: "A New Dimension in Ayurveda",
    tag: "Expanding into Integrated Ayurveda Facilities",
    points: [
      { kind: "branch", icon: "facility", text: "Hesaraghatta: Development of a 50-room Ayurveda healthcare facility." },
      { kind: "branch", icon: "retreat", text: "Balkatmane: Introduction of an Ayurveda retreat with 8 cottages." },
      { kind: "access", text: "Ayurveda treatments become eligible for insurance reimbursement, subject to applicable policy conditions." },
      { kind: "award", text: "Best Ayurveda Clinic & Hospital in Bangalore – Three Best Rated." },
    ],
  },
  {
    year: 2025,
    photos: [{ src: "/integrated-care/main-building.webp", alt: "The Keva Ayurveda main building" }],
    caption: "The Keva Ayurveda main building",
    map: { title: "Continued Recognition", summary: "Best Ayurveda Clinic & Hospital in Bangalore – Three Best Rated.", icon: "trophy" },
    title: "Continued Recognition",
    points: [
      { kind: "award", text: "Best Ayurveda Clinic & Hospital in Bangalore – Three Best Rated." },
      { kind: "milestone", icon: "network", text: "Strengthening the Keva healthcare network and patient experience." },
    ],
  },
  {
    year: 2026,
    photos: [{ src: "/spotlight/gic-empanelled.webp", alt: "General Insurance Council award naming Keva Ayurveda an empanelled hospital", mount: true }],
    map: { title: "Growing Beyond Bengaluru", summary: "New Branch: Nagpur, Maharashtra | 3rd NABH Accreditation | GIC Insurance Empanelment – Cashless & Reimbursement Facilities.", icon: "network" },
    title: "Growing Beyond Bengaluru",
    tag: "New Branch: Nagpur, Maharashtra",
    points: [
      { kind: "branch", text: "Expansion of Keva Ayurveda into Maharashtra." },
      { kind: "quality", text: "Third NABH accreditation." },
      { kind: "access", text: "GIC insurance empanelment." },
      { kind: "access", icon: "cashless", text: "Cashless and reimbursement healthcare facilities through applicable insurance arrangements." },
      { kind: "milestone", icon: "people", text: "Taking accessible Ayurveda to more patients and families." },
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
  /**
   * The full-width opening: one large photo, or two or three side by side. Keva's own photos are at most 1024px wide, so
   * they go in threes; one alone would be blurred across a wide screen. Hidden from screen readers.
   */
  photos: readonly { src: string; position?: string }[];
  /** small photos: hung as framed prints on a green wall instead of filling the banner */
  framed?: boolean;
};

export const growthChapters: GrowthChapter[] = [
  {
    id: "roots",
    title: "Putting down roots",
    from: 2011,
    to: 2016,
    summary: "One clinic at BTM Layout becomes three centres across Bengaluru, and the first awards arrive.",
    photos: [{ src: "/integrated-care/common-area.webp", position: "20% 50%" }, { src: "/integrated-care/main-building.webp", position: "50% 60%" }],
  },
  {
    id: "standard",
    title: "Raising the standard",
    from: 2017,
    to: 2019,
    summary: "The first NABH accreditation, two more centres, and national recognition for Dr. Krishna Kumar.",
    photos: [{ src: "/retreat/spa-2.jpg" }, { src: "/integrated-care/dining-area.webp" }],
  },
  {
    id: "anywhere",
    title: "Ayurveda, anywhere",
    from: 2020,
    to: 2023,
    summary: "Online consultations and the online pharmacy take Keva beyond its clinics; a second NABH accreditation follows.",
    photos: [{ src: "/spotlight/karnataka-business-awards-2022.webp" }, { src: "/spotlight/digital-transformer-2022.webp" }, { src: "/spotlight/kannada-prabha-2023.webp" }],
    framed: true,
  },
  {
    id: "beyond",
    title: "Growing beyond Bengaluru",
    from: 2024,
    to: 2026,
    summary: "A 50-room facility, a retreat in the hills, insurance cover for Ayurveda, and a first centre outside Karnataka.",
    photos: [{ src: "/retreat/bm-6.jpg" }, { src: "/retreat/bm24.jpg" }, { src: "/retreat/bm-8.jpg" }],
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
  photo: "/retreat/spa-1.jpg",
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

/** How many centres opened in a year; a year not listed opened none. Adds up to the presence branch's stops. */
const OPENED: Record<number, number> = { 2011: 1, 2013: 1, 2015: 1, 2017: 1, 2019: 1, 2021: 1, 2024: 2, 2026: 1 };

export type GrowthPoint = { year: number; title: string; summary: string; photo?: GrowthPhoto; opened: readonly string[]; centres: number; nabh: boolean; awards: number };

/** The growth line: for each year, the centres opened, the running total, and the accreditation and awards it brought. */
export function growthLine(): GrowthPoint[] {
  const stops = growthBranches.find((b) => b.id === "presence")?.stops ?? [];
  let centres = 0;
  return growthYears.map((y) => {
    const opened = stops.slice(centres, centres + (OPENED[y.year] ?? 0));
    centres += opened.length;
    return {
      year: y.year,
      title: y.title,
      summary: y.map.summary,
      photo: y.photos === "team" ? { src: "/doctors/panel/p27.webp", alt: "", cutout: true } : y.photos[0],
      opened,
      centres,
      nabh: y.points.some((p) => /NABH accreditation/i.test(p.text)),
      awards: y.points.filter((p) => p.kind === "award").length,
    };
  });
}

/* -------------------------------------------------------------------------- */
/*  Wall of Fame: the 21 laurels from kevaayurveda.com, as text               */
/* -------------------------------------------------------------------------- */

/**
 * Where the old wall and Keva's year list (21 Dec 2026) disagree, the year list wins, so this page never gives two
 * dates or names for one award: Practo was 2019 on the wall, BangaloreBest.com 2020, the second NABH accreditation
 * 2023, and the 2013 award read "Eminent Research".
 */
export const wallOfFame: { title: string; lead: string; items: readonly { year: number; title: string; by: string }[] } = {
  title: "Wall of Fame",
  lead: "The awards, accreditations and recognitions behind the story, year by year.",
  items: [
    { year: 2012, title: "Gold Star Award to Dr. Krishna Kumar", by: "Global Achievers Foundation" },
    { year: 2013, title: "Best Ayurveda Health Centre in Bangalore", by: "Emerging Research Awards" },
    { year: 2014, title: "Best Ayurveda Clinic in Bangalore", by: "Just Dial" },
    { year: 2014, title: "Fastest Growing Ayurveda Company", by: "Silicon Review, USA" },
    { year: 2015, title: "Best Weight Loss Centre in Karnataka", by: "Xel Healthcare Award" },
    { year: 2016, title: "Best Ayurveda Clinic", by: "India Healthcare Awards" },
    { year: 2016, title: "Best Ayurveda Doctor in Bangalore", by: "Lybrate" },
    { year: 2017, title: "Regional Ayurveda Company", by: "Times Now Award" },
    { year: 2017, title: "Best Ayurveda Company of the Year", by: "ASSOCHAM" },
    { year: 2017, title: "India’s first NABH-accredited Ayurveda centre", by: "Keva Ayurveda, BTM" },
    { year: 2018, title: "Mother Teresa National Award to Dr. Krishna Kumar", by: "National Press Council of India" },
    { year: 2019, title: "Best Ayurveda Entrepreneur, Dr. Krishna Kumar", by: "Business Excellence Awards" },
    { year: 2019, title: "Best NABH Ayurveda Company of the Year", by: "Zee Business Awards" },
    { year: 2020, title: "Top Rated Doctors", by: "Practo" },
    { year: 2021, title: "Best Ayurveda Hospital in Bangalore", by: "BangaloreBest.com" },
    { year: 2022, title: "Best Ayurveda Hospital & Clinic", by: "Karnataka Business Awards" },
    { year: 2022, title: "Digital Transformer Award", by: "Tally MSME Honours" },
    { year: 2022, title: "NABH-accredited Ayurveda company, second time", by: "National Accreditation Board for Hospitals" },
    { year: 2023, title: "Best Ayurveda Clinic in Bangalore", by: "Three Best Rated" },
    { year: 2024, title: "Best Ayurveda Clinic in Bangalore", by: "Three Best Rated" },
    { year: 2024, title: "Best Ayurveda Panchakarma Hospital in Bangalore", by: "Indian Achiever’s Awards" },
  ],
};
