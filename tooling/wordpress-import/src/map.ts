/**
 * Pure mapping from a WordPress snapshot to blog rows. No network, no database.
 *
 * Paths and slugs are always handled in their DECODED form (a slug WordPress stores as
 * `%f0%9f%8c%bf-x` becomes `🌿-x`), without a trailing slash. The storefront compares the decoded
 * request path, so the redirect file and `legacy_path` use the same form.
 */
import { decodeEntities, excerpt as cutExcerpt, plainText, sanitizeHtml } from '@store/db/html';
import type { MappedPost, MappedTerm, PostNotes, WpMedia, WpPost, WpSnapshot, WpTerm } from './types';

const WORDS_PER_MINUTE = 200;

/** Elements the sanitiser removes together with their content (mirrors @store/db/html). */
export const REMOVED_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'frameset', 'object', 'applet', 'noscript', 'noembed', 'template', 'svg', 'math',
  'form', 'textarea', 'select', 'button', 'head', 'title', 'canvas', 'video', 'audio', 'map', 'xmp', 'plaintext',
]);

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Decoded URL path without trailing slash; `/` for the root. */
export function decodePath(pathname: string): string {
  const decoded = pathname
    .split('/')
    .map((seg) => safeDecode(seg))
    .join('/')
    .replace(/\/+$/, '');
  return decoded.startsWith('/') ? decoded : `/${decoded}`;
}

/** `https://site/2026/10/03/my-post/` → `/2026/10/03/my-post`. */
export function legacyPathOf(link: string): string {
  return decodePath(new URL(link).pathname);
}

/** The site's host with and without `www.`, lower-case. */
export function siteHosts(siteUrl: string): Set<string> {
  const host = new URL(siteUrl).hostname.toLowerCase();
  const bare = host.replace(/^www\./, '');
  return new Set([bare, `www.${bare}`]);
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

/** Terms that have posts, with the same slug and the name's HTML entities decoded. */
export function mapTerms(terms: WpTerm[]): MappedTerm[] {
  return terms
    .filter((t) => t.count > 0)
    .map((t) => ({ slug: safeDecode(t.slug), name: decodeEntities(t.name).trim(), wpId: t.id }));
}

const sameName = (a: string, b: string) => decodeEntities(a).trim().toLowerCase() === decodeEntities(b).trim().toLowerCase();

/**
 * The post's terms in the order Yoast lists them (by name), followed by the post's remaining
 * terms in WordPress order. Yoast leaves "Uncategorized" out of articleSection; it is still linked.
 */
export function orderTerms(
  wpIds: number[],
  termsById: Map<number, WpTerm>,
  yoastNames: string[] | null,
): { slugs: string[]; unmatched: string[] } {
  const own = wpIds.map((id) => termsById.get(id)).filter((t): t is WpTerm => !!t);
  const ordered: WpTerm[] = [];
  const unmatched: string[] = [];
  for (const name of yoastNames ?? []) {
    const term = own.find((t) => sameName(t.name, name) && !ordered.includes(t));
    if (term) ordered.push(term);
    else unmatched.push(name);
  }
  for (const term of own) if (!ordered.includes(term)) ordered.push(term);
  return { slugs: ordered.map((t) => safeDecode(t.slug)), unmatched };
}

export interface LinkContext {
  /** Host used to resolve relative links. */
  primaryHost: string;
  hosts: Set<string>;
  /** Decoded old path without trailing slash → current post slug (current posts and renamed posts). */
  slugByOldPath: Map<string, string>;
}

const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const DATED_POST_PATH = /^\/\d{4}\/\d{2}\/\d{2}\/[^/]+$/;
const LIST_PATH = /^\/(?:category|tag|author|blogs)(?:\/|$)/;
const ODD_LINK = /claudeusercontent\.com|google\.[a-z.]+\/search\?q=(?:tel|https?)(?::|%3A)/i;

/** Where an internal link should point on the new site; null = leave the link as it is. */
export function newTargetFor(href: string, ctx: LinkContext): { to: string } | { unknownPost: string } | null {
  let url: URL;
  try {
    url = new URL(href, `https://${ctx.primaryHost}/`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!ctx.hosts.has(url.hostname.toLowerCase())) return null;
  const path = decodePath(url.pathname);
  const slug = ctx.slugByOldPath.get(path);
  if (slug) return { to: `/blog/${slug}${url.hash}` };
  if (LIST_PATH.test(path)) return { to: '/blog' };
  if (DATED_POST_PATH.test(path)) return { unknownPost: path };
  return null;
}

/**
 * Point links to old post URLs at `/blog/<slug>`, and links to category, tag, author and the old
 * list pages at `/blog`. Expects sanitised HTML (double-quoted `href`). Other links are untouched.
 */
export function rewriteLinks(html: string, ctx: LinkContext): { html: string; rewritten: number; unknownPostLinks: string[] } {
  let rewritten = 0;
  const unknownPostLinks: string[] = [];
  const out = html.replace(/(<a\b[^>]*?\shref=")([^"]*)(")/g, (whole, pre: string, value: string, post: string) => {
    const target = newTargetFor(decodeEntities(value), ctx);
    if (!target) return whole;
    if ('unknownPost' in target) {
      unknownPostLinks.push(target.unknownPost);
      return whole;
    }
    rewritten++;
    return `${pre}${escapeAttr(target.to)}${post}`;
  });
  return { html: out, rewritten, unknownPostLinks };
}

function countTags(html: string): Record<string, number> {
  const counts: Record<string, number> = {};
  const re = /<([a-zA-Z][a-zA-Z0-9]*)\b/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const tag = m[1]!.toLowerCase();
    counts[tag] = (counts[tag] ?? 0) + 1;
  }
  return counts;
}

/** Tags that appear fewer times after sanitising than before, with how many were lost. */
export function lostElements(before: string, after: string): Record<string, number> {
  const a = countTags(before.replace(/<!--[\s\S]*?(?:-->|$)/g, ''));
  const b = countTags(after);
  const lost: Record<string, number> = {};
  for (const [tag, n] of Object.entries(a)) {
    const diff = n - (b[tag] ?? 0);
    if (diff > 0) lost[tag] = diff;
  }
  return lost;
}

function isoUtc(wpGmt: string): string {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(wpGmt) ? wpGmt : `${wpGmt}Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`Not a date: ${wpGmt}`);
  return d.toISOString();
}

export interface MapContext {
  categoriesById: Map<number, WpTerm>;
  tagsById: Map<number, WpTerm>;
  mediaById: Map<number, WpMedia>;
  links: LinkContext;
}

/**
 * The sanitiser drops inline elements that hold only whitespace (`<strong> </strong>`, `<em><br></em>`).
 * When that element was the only gap between two words they run together ("visitwww.…"), so unwrap
 * them first: the space (or line break) stays, only the empty formatting goes.
 */
export function keepInlineGaps(html: string): string {
  return html.replace(
    /<(strong|b|em|i|span|u)\b[^>]*>((?:\s|&nbsp;|&#160;| |<br\s*\/?>)+)<\/\1\s*>/gi,
    (_whole, _tag: string, inner: string) => (/<br/i.test(inner) ? '<br>' : ' '),
  );
}

export function mapPost(post: WpPost, ctx: MapContext): { post: MappedPost; notes: PostNotes } {
  const slug = safeDecode(post.slug);
  const raw = post.contentRendered;
  // anchors: keep heading and section ids, the targets of the posts' table-of-contents links.
  const sanitised = sanitizeHtml(keepInlineGaps(raw), { anchors: true }) ?? '';
  const linked = rewriteLinks(sanitised, ctx.links);
  const body = linked.html;

  const wordsBefore = wordCount(plainText(raw));
  const wordsAfter = wordCount(plainText(body));

  // Kept verbatim, including WordPress's trailing " […]": Yoast prints this exact text as og:description,
  // and it cannot be regenerated later. The storefront tidies the ending for display on cards.
  // The live page's og:description is the excerpt exactly as WordPress prints it, so it wins where it
  // was read. Except when Yoast has its own description: then og:description is that text, not the excerpt.
  const yoastDescription = post.yoast.description ? decodeEntities(post.yoast.description).replace(/\s+/g, ' ').trim() : null;
  const og = post.ogDescription?.trim() || null;
  const excerptText = og && og !== yoastDescription ? og : plainText(post.excerptRendered);
  const media = post.featuredMedia ? ctx.mediaById.get(post.featuredMedia) : undefined;
  // A featured image the API will not show (private attachment) still has its URL in Yoast's og:image.
  const coverImage = media?.sourceUrl ?? (post.featuredMedia ? post.yoast.ogImage : null);

  const categories = orderTerms(post.categories, ctx.categoriesById, post.yoast.articleSection);
  const tags = orderTerms(post.tags, ctx.tagsById, post.yoast.keywords);

  const hrefs = [...body.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)].map((m) => decodeEntities(m[1]!));

  return {
    post: {
      sourceId: String(post.id),
      slug,
      title: plainText(post.titleRendered),
      body,
      excerpt: excerptText || cutExcerpt(plainText(body)),
      coverImage: coverImage ?? null,
      coverAlt: media?.altText.trim() || null,
      // Yoast gives these HTML-encoded (`&#8217;`); decoded, they are the exact text of today's <title> and description.
      seoTitle: post.yoast.title ? decodeEntities(post.yoast.title) : null,
      // The live page's <meta name="description"> first: it is what Google reads today. Most posts get
      // it from the theme (a hand-written excerpt), which Yoast's API data does not include.
      seoDescription: post.metaDescription?.trim() || (post.yoast.description ? decodeEntities(post.yoast.description) : null),
      publishedAt: isoUtc(post.dateGmt),
      modifiedAt: isoUtc(post.modifiedGmt || post.dateGmt),
      readingMinutes: readingMinutes(wordsAfter),
      legacyPath: legacyPathOf(post.link),
      categorySlugs: categories.slugs,
      tagSlugs: tags.slugs,
    },
    notes: {
      sourceId: String(post.id),
      slug,
      lostElements: lostElements(raw, sanitised),
      wordsBefore,
      wordsAfter,
      brokenAnchors: hrefs.filter((h) => h.startsWith('#') && h.length > 1),
      unknownPostLinks: linked.unknownPostLinks,
      rewrittenLinks: linked.rewritten,
      oddLinks: hrefs.filter((h) => ODD_LINK.test(h)),
      h1Count: (raw.match(/<h1\b/gi) ?? []).length,
      unmatchedSections: categories.unmatched,
      unmatchedKeywords: tags.unmatched,
    },
  };
}

export interface MappedBlog {
  siteUrl: string;
  categories: MappedTerm[];
  tags: MappedTerm[];
  posts: MappedPost[];
  notes: PostNotes[];
}

/**
 * Map a whole snapshot. `renamed` holds old paths WordPress redirects today (decoded, no trailing
 * slash) → the current post's legacy path; links to them are rewritten too.
 */
export function mapSnapshot(snapshot: WpSnapshot, renamed: Map<string, string> = new Map()): MappedBlog {
  const hosts = siteHosts(snapshot.source.url);
  const slugByOldPath = new Map<string, string>();
  for (const p of snapshot.posts) slugByOldPath.set(legacyPathOf(p.link), safeDecode(p.slug));
  for (const [oldPath, currentPath] of renamed) {
    const slug = slugByOldPath.get(currentPath);
    if (slug && !slugByOldPath.has(oldPath)) slugByOldPath.set(oldPath, slug);
  }
  const ctx: MapContext = {
    categoriesById: new Map(snapshot.categories.map((t) => [t.id, t])),
    tagsById: new Map(snapshot.tags.map((t) => [t.id, t])),
    mediaById: new Map(snapshot.media.map((m) => [m.id, m])),
    links: { primaryHost: new URL(snapshot.source.url).hostname.toLowerCase(), hosts, slugByOldPath },
  };

  const seen = new Map<string, number>();
  const posts: MappedPost[] = [];
  const notes: PostNotes[] = [];
  for (const wp of snapshot.posts) {
    const mapped = mapPost(wp, ctx);
    const clash = seen.get(mapped.post.slug);
    if (clash !== undefined) throw new Error(`Two WordPress posts share the slug "${mapped.post.slug}" (ids ${clash} and ${wp.id}).`);
    seen.set(mapped.post.slug, wp.id);
    posts.push(mapped.post);
    notes.push(mapped.notes);
  }
  return { siteUrl: snapshot.source.url, categories: mapTerms(snapshot.categories), tags: mapTerms(snapshot.tags), posts, notes };
}
