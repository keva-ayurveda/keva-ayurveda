/**
 * The two treatment listing pages (/rejuvenative-treatments-details and /special-ayurveda-treatments).
 * Each treatment is one section on its page, reached by `#<id>`: the ids are the ones the WordPress
 * site uses, so old links and the menu keep working (Keva platform plan, 05 §5).
 * In every text field `**text**` marks bold.
 */
export type TreatmentGroup = {
  /** "" for a list that simply continues the paragraph above it. */
  heading: string;
  items?: string[];
  paragraphs?: string[];
};

export type Treatment = {
  /** Anchor id, as on the WordPress page. */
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
  paragraphs: string[];
  groups: TreatmentGroup[];
  /** Paragraphs that follow the lists. */
  closing?: string[];
  availableAt?: string;
  duration?: string;
  /** Display text only ("₹2,499"); nothing is sold from this page. */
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
