export type NavLink = { label: string; href: string; external?: boolean };

export type NavGroup = {
  label: string;
  href: string;
  external?: boolean;
  groups?: NavSection[];
  /** Desktop panel: list the sections as rows, each opening its links in a second panel beside it. */
  flyout?: boolean;
};

/** One titled list inside a menu panel. */
export type NavSection = {
  title?: string;
  items: NavLink[];
  /** Closing link under a shortened list ("Show more"), going to the page with the full list. */
  more?: NavLink;
  /** Desktop panel: sit under the previous section instead of starting a new column. */
  stacked?: boolean;
};

export type Speciality = {
  title: string;
  blurb: string;
  href: string;
  icon: string; // key into components/ui/icon map
  /** card photo (also the banner of the speciality's own page) */
  image: string;
};

export type Review = { name: string; text: string; verified?: boolean };

export type PlatformReviews = {
  platform: string;
  rating: number;
  scale: number;
  reviews: Review[];
};

/** A FAQ answer is a list of blocks: a string is a paragraph, a string[] is a bullet list. */
export type FaqBlock = string | string[];
export type Faq = { q: string; a: FaqBlock[] };

export type Clinic = { name: string; area: string };

export type Doctor = {
  slug: string;
  name: string;
  role: string;
  photo: string;
  /** transparent full-figure cut-out used on the home page "panel" stage */
  cutout?: string;
  credentials?: string;
  /** a few short specialty tags for the home-page cards, taken from the doctor's published profile */
  specialties?: string[];
  experience?: string;
  /** Optional per-doctor figure, e.g. "5,000+". When absent the clinic-wide figure is shown. */
  patients?: string;
  about: string[];
  areas?: string[];
};
