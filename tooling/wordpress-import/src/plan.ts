/** The dry-run plan: everything an apply would do, as data. Pure. */
import type { PostAction } from './db';
import type { ExternalImage, ImagePlan } from './images';
import { REMOVED_WITH_CONTENT, type MappedBlog } from './map';
import type { RedirectBuild } from './redirects';
import type { MappedPost, MappedTerm, OldUrlCheck, PostNotes, PostStatus, WpSnapshot } from './types';

export interface Plan {
  source: { url: string; fetchedAt: string };
  options: { status: PostStatus; skipImages: boolean; force: boolean; comparedWith: 'database' | 'none' };
  counts: {
    posts: number;
    create: number;
    update: number;
    unchanged: number;
    categories: number;
    categoriesSkipped: number;
    tags: number;
    tagsSkipped: number;
    images: number;
    featuredImages: number;
    bodyImages: number;
    imageProblems: number;
    redirects: number;
    postRedirects: number;
    renamedRedirects: number;
    renamedByCanonical: number;
  };
  categories: (MappedTerm & { posts: number })[];
  tags: (MappedTerm & { posts: number })[];
  /** WordPress terms with no posts; not imported. */
  skippedTerms: { categories: string[]; tags: string[] };
  posts: (MappedPost & { action: PostAction })[];
  notes: PostNotes[];
  /** Posts with real categories or tags whose WordPress page has no articleSection / keywords today. */
  schemaGaps: { slug: string; what: string }[];
  /** WordPress ids of posts whose cover came from Yoast's og:image (featured image hidden by the API). */
  coverFromOgImage: string[];
  images: { publicBase: string | null; items: ImagePlan[]; external: ExternalImage[] };
  redirects: { file: string; total: number; posts: number; kept: number; renamed: { from: string; to: string }[] };
  oldUrls: { checked: number; rejectedLines: string[]; results: OldUrlCheck[] } | null;
}

export interface PlanInput {
  snapshot: WpSnapshot;
  blog: MappedBlog;
  /** Posts as they would be stored (image URLs already swapped when the media base is known). */
  posts: MappedPost[];
  actions: Map<string, PostAction>;
  images: { publicBase: string | null; items: ImagePlan[]; external: ExternalImage[] };
  redirects: RedirectBuild;
  redirectsFile: string;
  oldUrls: Plan['oldUrls'];
  options: Plan['options'];
}

export function buildPlan(input: PlanInput): Plan {
  const { snapshot, blog, images, redirects } = input;
  const uses = (key: 'categorySlugs' | 'tagSlugs') => {
    const n = new Map<string, number>();
    for (const p of blog.posts) for (const slug of p[key]) n.set(slug, (n.get(slug) ?? 0) + 1);
    return n;
  };
  const catUses = uses('categorySlugs');
  const tagUses = uses('tagSlugs');
  const posts = input.posts.map((p) => ({ ...p, action: input.actions.get(p.sourceId) ?? ('create' as PostAction) }));
  const count = (a: PostAction) => posts.filter((p) => p.action === a).length;
  const skipped = (terms: WpSnapshot['categories']) => terms.filter((t) => t.count <= 0).map((t) => t.slug);

  const mediaIds = new Set(snapshot.media.map((m) => m.id));
  const uncategorized = new Set(snapshot.categories.filter((t) => t.slug === 'uncategorized').map((t) => t.id));
  const schemaGaps: Plan['schemaGaps'] = [];
  for (const p of snapshot.posts) {
    if (!p.yoast.articleSection && p.categories.some((id) => !uncategorized.has(id))) schemaGaps.push({ slug: p.slug, what: 'has categories, no articleSection' });
    if (!p.yoast.keywords && p.tags.length) schemaGaps.push({ slug: p.slug, what: 'has tags, no keywords' });
  }

  return {
    source: snapshot.source,
    options: input.options,
    counts: {
      posts: posts.length,
      create: count('create'),
      update: count('update'),
      unchanged: count('unchanged'),
      categories: blog.categories.length,
      categoriesSkipped: snapshot.categories.length - blog.categories.length,
      tags: blog.tags.length,
      tagsSkipped: snapshot.tags.length - blog.tags.length,
      images: images.items.length,
      featuredImages: images.items.filter((i) => i.kind === 'featured').length,
      bodyImages: images.items.filter((i) => i.kind === 'body').length,
      imageProblems: images.items.filter((i) => i.problem).length,
      redirects: redirects.redirects.length,
      postRedirects: redirects.posts,
      renamedRedirects: redirects.renamed.length,
      renamedByCanonical: redirects.renamedByCanonical,
    },
    categories: blog.categories.map((c) => ({ ...c, posts: catUses.get(c.slug) ?? 0 })),
    tags: blog.tags.map((t) => ({ ...t, posts: tagUses.get(t.slug) ?? 0 })),
    skippedTerms: { categories: skipped(snapshot.categories), tags: skipped(snapshot.tags) },
    posts,
    notes: blog.notes,
    schemaGaps,
    coverFromOgImage: snapshot.posts.filter((p) => p.featuredMedia && !mediaIds.has(p.featuredMedia) && p.yoast.ogImage).map((p) => String(p.id)),
    images,
    redirects: { file: input.redirectsFile, total: redirects.redirects.length, posts: redirects.posts, kept: redirects.kept, renamed: redirects.renamed },
    oldUrls: input.oldUrls,
  };
}

/** Lost elements split into the ones that took content with them and plain wrappers. */
export function splitLost(lost: Record<string, number>): { removed: Record<string, number>; images: number; unwrapped: Record<string, number> } {
  const removed: Record<string, number> = {};
  const unwrapped: Record<string, number> = {};
  let images = 0;
  for (const [tag, n] of Object.entries(lost)) {
    if (tag === 'img') images = n;
    else if (tag === 'h1') continue; // stored as h2; reported separately
    else if (REMOVED_WITH_CONTENT.has(tag)) removed[tag] = n;
    else unwrapped[tag] = n;
  }
  return { removed, images, unwrapped };
}

export function wordDeltaPercent(before: number, after: number): number {
  if (before === 0) return after === 0 ? 0 : 100;
  return (Math.abs(after - before) / before) * 100;
}
