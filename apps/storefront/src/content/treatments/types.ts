/**
 * The treatments. The two listing pages (/rejuvenative-treatments-details and /special-ayurveda-treatments)
 * keep their WordPress address and show every treatment as a section reached by `#<id>`: the ids are the
 * ones the WordPress site uses, so old links keep working (Keva platform plan, 05 §5). Each treatment
 * also has its own page at /treatment/<id>, which the menu links to.
 * In every text field `**text**` marks bold.
 */

/** One card in a list. A plain string is a card with a title only; `text` is the line under the title. */
export type TreatmentItem = string | { title: string; text: string };

export type TreatmentGroup = {
  /** "" for a list that simply continues the paragraph above it. */
  heading: string;
  items?: TreatmentItem[];
  paragraphs?: string[];
};

export type Treatment = {
  /** Anchor id on the listing page, as on WordPress; also the URL slug of the treatment's own page. */
  id: string;
  /** Other spellings of the id that old links use (ids are case-sensitive). */
  altIds?: string[];
  /** Short name for the jump list. */
  name: string;
  /** Full heading. */
  title: string;
  /** The short line WordPress shows under the heading ("For Hypertension"). */
  tagline: string;
  /** 251 x 251 illustration in /public/treatments. */
  image?: string;
  /**
   * Wide banner photo. Normally left unset: a file named /public/treatments/hero/<id>.webp (or .jpg, .png)
   * is picked up on its own, and the listing page's photo is used until one exists.
   */
  heroImage?: string;
  paragraphs: string[];
  groups: TreatmentGroup[];
  /** Paragraphs that follow the lists. */
  closing?: string[];
  availableAt?: string;
  duration?: string;
  /** Display text only ("₹2,499"); nothing is sold from the page. */
  price?: string;
};

export type TreatmentHub = {
  /** URL path without the leading slash. */
  slug: string;
  /** Visible H1. */
  title: string;
  /** Banner photo behind the title (in /public). */
  heroImage?: string;
  /** <title>, exactly as Yoast prints it today. */
  seoTitle: string;
  /** Meta description. WordPress has none for these pages, so this is unset until Keva writes one. */
  description?: string;
  ogDescription?: string;
  ogImage?: string;
  publishedAt: string;
  modifiedAt?: string;
  intro: string[];
  items: Treatment[];
};
