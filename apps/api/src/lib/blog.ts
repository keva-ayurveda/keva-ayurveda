import { z } from 'zod';
import { SLUG_RE } from '@store/core';
import { plainText, sanitizeHtml } from '@store/db/html';

/**
 * Blog rules that need no database (Keva-owned; see BLOG.md and docs/plans/blog-contract.md):
 * slugs, reading time, input shapes, category ordering and the related-post ranking. Kept apart
 * from routes/blog.ts so every rule here is unit-tested (src/blog.test.ts).
 */

// ---------------- Slugs ----------------

export const SLUG_MAX = 120;

/**
 * URL slug from a title: lower-case ASCII words joined by single hyphens. Accents are folded
 * (é → e), `&` reads as "and", apostrophes vanish instead of splitting a word. Returns '' when
 * nothing usable is left (a title in another script), which the caller turns into "send a slug".
 */
export function slugify(input: string, max = SLUG_MAX): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= max) return slug;
  // Cut at a word boundary when one is reasonably close, so a slug does not end mid-word.
  const cut = slug.slice(0, max);
  const dash = cut.lastIndexOf('-');
  return (dash > max * 0.6 ? cut.slice(0, dash) : cut).replace(/-+$/g, '');
}

/** A slug an editor may type: lower-case letters and digits in hyphen-separated words. */
export function isValidSlug(slug: string): boolean {
  return slug.length <= SLUG_MAX && SLUG_RE.test(slug);
}

// ---------------- Body ----------------

/** Words per minute used for the "n min read" label. */
export const READING_WPM = 200;

/** Whole minutes to read `html` at ~200 words a minute; at least 1, or null when there is no text. */
export function readingMinutes(html: string | null | undefined): number | null {
  const text = plainText(html);
  if (!text) return null;
  const words = text.split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.ceil(words / READING_WPM)) : null;
}

/** The body as stored: allowlist-sanitised HTML ('' when nothing readable is left) and its reading time. */
export function prepareBody(raw: string): { body: string; readingMinutes: number | null } {
  // anchors: keep heading ids, so a post's table of contents (`href="#section"`) still works.
  const body = sanitizeHtml(raw, { anchors: true }) ?? '';
  return { body, readingMinutes: readingMinutes(body) };
}

// ---------------- Input shapes ----------------

const BODY_MAX = 500_000;

/** '' from a cleared form field means "no value", the same as null. */
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (typeof v === 'string' ? v.trim() || null : v));

const uuidList = (max: number) =>
  z
    .array(z.string().uuid())
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, 'ids must be unique');

const slugField = z.string().trim().min(1).max(SLUG_MAX);

const postFields = {
  title: z.string().trim().min(1).max(200),
  // Format is checked in the handler, not here: a post imported with an older slug shape must
  // stay editable as long as the slug itself is not being changed.
  slug: slugField.optional(),
  // Rich-text HTML from the editor. The cap stops a runaway paste storing megabytes per row.
  body: z.string().max(BODY_MAX),
  excerpt: optionalText(500),
  coverImage: optionalText(2000),
  coverAlt: optionalText(300),
  seoTitle: optionalText(200),
  seoDescription: optionalText(500),
  status: z.enum(['draft', 'published']),
  // ISO string from the form's date input; stored as a timestamp.
  publishedAt: z.coerce.date().nullable().optional(),
  categoryIds: uuidList(20),
  primaryCategoryId: z.string().uuid().nullable().optional(),
  tagIds: uuidList(100),
};

/** POST /v1/admin/blog/posts. Unknown keys are refused, so a typo is a 400, not a silent no-op. */
export const postCreateInput = z.object(postFields).strict();
/** PATCH /v1/admin/blog/posts/:id — any subset of the same fields. */
export const postPatchInput = z.object(postFields).partial().strict();
export type PostCreateInput = z.infer<typeof postCreateInput>;
export type PostPatchInput = z.infer<typeof postPatchInput>;

export const categoryCreateInput = z
  .object({ name: z.string().trim().min(1).max(120), slug: slugField.optional(), description: optionalText(1000) })
  .strict();
export const categoryPatchInput = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    slug: slugField.optional(),
    description: optionalText(1000),
    position: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();

export const tagCreateInput = z.object({ name: z.string().trim().min(1).max(120), slug: slugField.optional() }).strict();
export const tagPatchInput = z
  .object({ name: z.string().trim().min(1).max(120).optional(), slug: slugField.optional() })
  .strict();
export const tagMergeInput = z.object({ intoId: z.string().uuid() }).strict();

const page = z.coerce.number().int().min(1).max(100_000).catch(1);

/** Public list paging: 12 a page by default, 50 at most. Bad values fall back instead of failing. */
export const publicListQuery = z.object({
  page,
  perPage: z.coerce.number().int().min(1).catch(12).transform((n) => Math.min(n, 50)),
});

export const adminListQuery = z.object({
  page,
  perPage: z.coerce.number().int().min(1).catch(20).transform((n) => Math.min(n, 100)),
  q: z.string().trim().max(100).optional(),
  status: z.enum(['draft', 'published']).optional(),
  // A category / tag id or slug.
  category: z.string().trim().min(1).max(SLUG_MAX).optional(),
  tag: z.string().trim().min(1).max(SLUG_MAX).optional(),
});

export function pageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage));
}

// ---------------- Old tag URLs ----------------

/** WordPress's catch-all category: never the "closest category" of a tag. */
export const UNCATEGORIZED_SLUG = 'uncategorized';

export interface TagCategoryCount {
  /** Category slug. */
  slug: string;
  /** Published posts that have both this tag and this category. */
  shared: number;
  /** Published posts in the category overall. */
  total: number;
}

/**
 * Where an old `/tag/<slug>/` URL goes (docs/plans/2026-12-05-blog-migration.md, "Redirects"): the
 * category that most of the tag's published posts are in. Ties go to the bigger category, then to the
 * slug, so the answer never changes between calls. Uncategorized is skipped. Null when no category
 * fits, and the caller sends the tag to /blog.
 */
export function tagTargetCategory(counts: TagCategoryCount[]): string | null {
  const best = counts
    .filter((c) => c.slug !== UNCATEGORIZED_SLUG && c.shared > 0)
    .sort((a, b) => b.shared - a.shared || b.total - a.total || a.slug.localeCompare(b.slug))[0];
  return best?.slug ?? null;
}

// ---------------- Categories of a post ----------------

export interface PostCategoryRow {
  categoryId: string;
  isPrimary: boolean;
  position: number;
}

/**
 * The join rows for a post's categories: positions follow the given order and exactly one row is
 * primary whenever there is at least one category. The primary is the one asked for, else the
 * post's current primary if it is still in the list (a PATCH that only reorders must not move
 * it), else the first. Returns an error when the requested primary is not one of the categories.
 */
export function resolveCategories(
  categoryIds: string[],
  primaryCategoryId: string | null | undefined,
  currentPrimaryId: string | null = null,
): { rows: PostCategoryRow[] } | { error: 'primary_not_in_categories' } {
  if (primaryCategoryId && !categoryIds.includes(primaryCategoryId)) return { error: 'primary_not_in_categories' };
  const primary =
    primaryCategoryId ?? (currentPrimaryId && categoryIds.includes(currentPrimaryId) ? currentPrimaryId : categoryIds[0]);
  return { rows: categoryIds.map((categoryId, position) => ({ categoryId, isPrimary: categoryId === primary, position })) };
}

// ---------------- Publishing ----------------

/**
 * The publish date to store. A post that goes live without a date gets "now"; a date, once set,
 * is only ever replaced by another date, never cleared — it is what locks the slug, so it has to
 * keep meaning "this URL has been public". A draft that was never published stores no date.
 */
export function resolvePublishedAt(
  status: 'draft' | 'published',
  requested: Date | null | undefined,
  existing: Date | null,
  now: Date = new Date(),
): Date | null {
  if (status === 'published') return requested ?? existing ?? now;
  return existing ? (requested ?? existing) : null;
}

// ---------------- Related posts ----------------

export const RELATED_LIMIT = 4;
export const RELATED_POINTS = { primaryCategory: 3, category: 2, tag: 1 } as const;

export interface RelatedSubject {
  primaryCategoryId: string | null;
  categoryIds: string[];
  tagIds: string[];
}

export interface RelatedCandidate {
  id: string;
  publishedAt: Date | null;
  categoryIds: string[];
  tagIds: string[];
}

/**
 * How related `candidate` is to the post being read: 3 if it is in that post's primary category,
 * 2 for each other category they share, 1 for each tag they share.
 */
export function relatedScore(subject: RelatedSubject, candidate: Pick<RelatedCandidate, 'categoryIds' | 'tagIds'>): number {
  const theirCategories = new Set(candidate.categoryIds);
  const theirTags = new Set(candidate.tagIds);
  let score = 0;
  for (const id of new Set(subject.categoryIds)) {
    if (!theirCategories.has(id)) continue;
    score += id === subject.primaryCategoryId ? RELATED_POINTS.primaryCategory : RELATED_POINTS.category;
  }
  for (const id of new Set(subject.tagIds)) {
    if (theirTags.has(id)) score += RELATED_POINTS.tag;
  }
  return score;
}

/**
 * Ids of the posts to show under an article: highest score first, then newest. Posts that share
 * nothing score 0 and sort after every scored post, newest first, so they fill the list when
 * fewer than `limit` posts are actually related. `candidates` must not include the post itself.
 */
export function pickRelated(subject: RelatedSubject, candidates: RelatedCandidate[], limit = RELATED_LIMIT): string[] {
  return candidates
    .map((c) => ({ id: c.id, at: c.publishedAt?.getTime() ?? 0, score: relatedScore(subject, c) }))
    .sort((a, b) => b.score - a.score || b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, limit)
    .map((c) => c.id);
}

// ---------------- Misc ----------------

/** Escape `%`, `_` and `\` so a search term is matched literally inside an ILIKE pattern. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Postgres unique_violation, as thrown by postgres.js (directly or wrapped as `cause`). */
export function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null ? (e as { code?: unknown }).code : undefined);
  return code(err) === '23505' || code((err as { cause?: unknown } | null)?.cause) === '23505';
}
