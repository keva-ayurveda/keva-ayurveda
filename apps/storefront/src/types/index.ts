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
  /** How many patients rated, as the platform shows it (e.g. "4112"). Left out until a figure is confirmed. */
  ratingsCount?: string;
  reviews: Review[];
};

/** A FAQ answer is a list of blocks: a string is a paragraph, a string[] is a bullet list. */
export type FaqBlock = string | string[];
export type Faq = { q: string; a: FaqBlock[] };

export type Clinic = { name: string; area: string };

/** A branch listed in the footer; mapsUrl opens its own Google Maps listing. */
export type MapLink = { name: string; mapsUrl: string };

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

/** A wide promo card (components/ui/feature-banner.tsx): text and a button on the left, an illustration on the right. */
export type FeatureBannerContent = {
  title: string;
  subtitle: string;
  /**
   * The button. With `enquiry` it opens the site's enquiry popup, message filled in with `enquiry.about`, and
   * `href` (a WhatsApp chat) is where it goes when website bookings are off.
   */
  cta: { label: string; href: string; external?: boolean; enquiry?: { about: string } };
  /** Flat illustration, 3:2, drawn on its own vertical gradient. Decorative: the text carries the message. */
  image: { src: string; width: number; height: number };
  /**
   * The illustration's background, sampled down its left edge, so the card continues it without a seam:
   * `top` fills the card behind the text on phones (it matches the image's top row), `gradient` fills the
   * whole card from md up, where the image spans the card's full height.
   */
  background: { top: string; gradient: string };
};
