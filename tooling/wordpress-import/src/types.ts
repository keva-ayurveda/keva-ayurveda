/** Shapes shared by the importer. The snapshot holds only the WordPress fields the importer reads. */

export interface WpTerm {
  id: number;
  slug: string;
  /** As WordPress renders it: may contain HTML entities (`&amp;`). */
  name: string;
  count: number;
}

export interface WpMediaSize {
  width: number | null;
  height: number | null;
  filesize: number | null;
  mimeType: string | null;
  sourceUrl: string;
}

export interface WpMedia {
  id: number;
  sourceUrl: string;
  altText: string;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  filesize: number | null;
  /** Smaller renditions WordPress generated; used only when the original is over the bucket limit. */
  sizes: WpMediaSize[];
}

export interface WpYoast {
  title: string | null;
  description: string | null;
  ogImage: string | null;
  /** Article.articleSection from the schema graph, in Yoast's order. Null when the field is absent. */
  articleSection: string[] | null;
  /** Article.keywords from the schema graph, in Yoast's order. Null when the field is absent. */
  keywords: string[] | null;
}

export interface WpPost {
  id: number;
  slug: string;
  link: string;
  /** Site-local time, no zone. */
  date: string;
  dateGmt: string;
  modifiedGmt: string;
  titleRendered: string;
  contentRendered: string;
  excerptRendered: string;
  featuredMedia: number;
  categories: number[];
  tags: number[];
  yoast: WpYoast;
  /**
   * `<meta name="description">` of the live post page, decoded; null when the page has none.
   * Missing in snapshots made before this was read.
   */
  metaDescription?: string | null;
  /** `<meta property="og:description">` of the live post page, decoded. Same caveat. */
  ogDescription?: string | null;
}

/** One old URL checked against WordPress (`--old-urls`). */
export interface OldUrlCheck {
  /** The URL as given in the file. */
  url: string;
  /** Decoded path without trailing slash. */
  path: string;
  /** First HTTP status WordPress answered with (0 = network error). */
  status: number;
  /** Decoded path, without trailing slash, of the final redirect target on the same site; null when it did not redirect. */
  targetPath: string | null;
  hops: number;
  /**
   * When WordPress serves the old URL itself (200, no redirect to a post): the decoded path of the
   * page's rel=canonical, if it differs. WordPress answers some mistyped slugs with the real post.
   */
  canonicalPath?: string | null;
}

export interface WpSnapshot {
  version: 1;
  source: { url: string; fetchedAt: string };
  posts: WpPost[];
  categories: WpTerm[];
  tags: WpTerm[];
  media: WpMedia[];
  /** Present when the run that made the snapshot was given `--old-urls`. */
  oldUrlChecks?: OldUrlCheck[];
}

export type PostStatus = 'draft' | 'published';

export interface MappedTerm {
  slug: string;
  name: string;
  wpId: number;
}

export interface MappedPost {
  sourceId: string;
  slug: string;
  title: string;
  body: string;
  excerpt: string | null;
  coverImage: string | null;
  coverAlt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** ISO, UTC. */
  publishedAt: string;
  /** WordPress `modified_gmt`, ISO, UTC. Stored as `updated_at`; re-runs compare against it. */
  modifiedAt: string;
  readingMinutes: number;
  legacyPath: string;
  /** Category slugs in order; the first is the primary category. */
  categorySlugs: string[];
  /** Tag slugs in order. */
  tagSlugs: string[];
}

/** What the sanitiser and link rewriter changed in one post; feeds summary.md. */
export interface PostNotes {
  sourceId: string;
  slug: string;
  /** Tags whose count dropped between WordPress HTML and the stored body, e.g. { script: 1 }. */
  lostElements: Record<string, number>;
  wordsBefore: number;
  wordsAfter: number;
  /** In-page links (`href="#x"`) whose target `id` the sanitiser removed. */
  brokenAnchors: string[];
  /** Links to old post URLs that are not a known post (left unchanged). */
  unknownPostLinks: string[];
  rewrittenLinks: number;
  /** Links that look like editing mistakes on WordPress (left unchanged), e.g. a Google search URL wrapping the real link. */
  oddLinks: string[];
  /** `h1` headings inside the body; the sanitiser stores them as `h2` (the page title is the only h1). */
  h1Count: number;
  /** Yoast names that matched none of the post's own terms. */
  unmatchedSections: string[];
  unmatchedKeywords: string[];
}
