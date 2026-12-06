/**
 * Database side of the importer. `loadExisting` only reads; `upsertTerms` and `writePost` write
 * and are called only under `--apply`.
 *
 * `@store/db` opens its connection from DATABASE_URL when the module is first imported, so it is
 * imported lazily here: a `--no-db` run never loads it and never connects.
 *
 * Re-runs: `updated_at` is set to the post's WordPress `modified_gmt` on import. A later run
 * rewrites a post only when WordPress's `modified_gmt` is newer than the row's `updated_at`. A post
 * edited in admin after the import has a newer `updated_at`, so it is left alone until WordPress
 * changes again.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { MappedPost, MappedTerm, PostStatus } from './types';

export const SOURCE = 'wordpress';

type Db = (typeof import('@store/db'))['db'];
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function openDb(): Promise<Db> {
  const mod = await import('@store/db');
  if (!mod.db) throw new Error('DATABASE_URL is not set.');
  return mod.db;
}

export interface ExistingPost {
  id: string;
  sourceId: string;
  slug: string;
  updatedAt: Date;
}

export type PostAction = 'create' | 'update' | 'unchanged';

/** Pure: what a run does with one post. */
export function decideAction(existing: Pick<ExistingPost, 'updatedAt'> | undefined, modifiedAt: string, force = false): PostAction {
  if (!existing) return 'create';
  if (force) return 'update';
  return new Date(modifiedAt).getTime() > existing.updatedAt.getTime() ? 'update' : 'unchanged';
}

/** Posts already imported from WordPress, by WordPress id. Read-only. */
export async function loadExisting(db: Db): Promise<Map<string, ExistingPost>> {
  const { blogPosts } = await import('@store/db/schema');
  const rows = await db
    .select({ id: blogPosts.id, sourceId: blogPosts.sourceId, slug: blogPosts.slug, updatedAt: blogPosts.updatedAt })
    .from(blogPosts)
    .where(eq(blogPosts.source, SOURCE));
  return new Map(rows.filter((r) => r.sourceId !== null).map((r) => [r.sourceId!, { ...r, sourceId: r.sourceId! }]));
}

export interface TermIds {
  categoryIdBySlug: Map<string, string>;
  tagIdBySlug: Map<string, string>;
  categoriesCreated: number;
  tagsCreated: number;
}

/**
 * Create the categories and tags that do not exist yet (matched by slug) and return every id.
 * An existing term keeps its name and position: it may have been renamed in admin since.
 */
export async function upsertTerms(db: Db, categories: MappedTerm[], tags: MappedTerm[]): Promise<TermIds> {
  const { blogCategories, blogTags } = await import('@store/db/schema');
  return db.transaction(async (tx) => {
    let categoriesCreated = 0;
    let tagsCreated = 0;
    if (categories.length) {
      const made = await tx
        .insert(blogCategories)
        .values(categories.map((c, i) => ({ slug: c.slug, name: c.name, position: i })))
        .onConflictDoNothing({ target: blogCategories.slug })
        .returning({ id: blogCategories.id });
      categoriesCreated = made.length;
    }
    for (let i = 0; i < tags.length; i += 200) {
      const made = await tx
        .insert(blogTags)
        .values(tags.slice(i, i + 200).map((t) => ({ slug: t.slug, name: t.name })))
        .onConflictDoNothing({ target: blogTags.slug })
        .returning({ id: blogTags.id });
      tagsCreated += made.length;
    }
    const catRows = categories.length
      ? await tx.select({ id: blogCategories.id, slug: blogCategories.slug }).from(blogCategories).where(inArray(blogCategories.slug, categories.map((c) => c.slug)))
      : [];
    const tagRows = tags.length
      ? await tx.select({ id: blogTags.id, slug: blogTags.slug }).from(blogTags).where(inArray(blogTags.slug, tags.map((t) => t.slug)))
      : [];
    return {
      categoryIdBySlug: new Map(catRows.map((r) => [r.slug, r.id])),
      tagIdBySlug: new Map(tagRows.map((r) => [r.slug, r.id])),
      categoriesCreated,
      tagsCreated,
    };
  });
}

function need(map: Map<string, string>, slug: string, kind: string): string {
  const id = map.get(slug);
  if (!id) throw new Error(`${kind} "${slug}" is not in the database`);
  return id;
}

/**
 * Write one post in one transaction: insert or update by (source, source_id), then replace its
 * category and tag links. The decision is re-made against the row as it is now (locked), so two
 * runs cannot both create the post. An existing post keeps its status.
 */
export async function writePost(
  db: Db,
  post: MappedPost,
  terms: TermIds,
  options: { status: PostStatus; force: boolean },
): Promise<PostAction> {
  const { blogPosts, blogPostCategories, blogPostTags } = await import('@store/db/schema');
  return db.transaction(async (tx: Tx) => {
    const [existing] = await tx
      .select({ id: blogPosts.id, updatedAt: blogPosts.updatedAt })
      .from(blogPosts)
      .where(and(eq(blogPosts.source, SOURCE), eq(blogPosts.sourceId, post.sourceId)))
      .for('update');
    const action = decideAction(existing, post.modifiedAt, options.force);
    if (action === 'unchanged') return action;

    const [slugOwner] = await tx.select({ id: blogPosts.id }).from(blogPosts).where(eq(blogPosts.slug, post.slug));
    if (slugOwner && slugOwner.id !== existing?.id) throw new Error(`the slug "${post.slug}" is already used by another post`);

    const fields = {
      slug: post.slug,
      title: post.title,
      body: post.body,
      excerpt: post.excerpt,
      coverImage: post.coverImage,
      coverAlt: post.coverAlt,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription,
      publishedAt: new Date(post.publishedAt),
      updatedAt: new Date(post.modifiedAt),
      readingMinutes: post.readingMinutes,
      legacyPath: post.legacyPath,
    };
    let postId: string;
    if (existing) {
      await tx.update(blogPosts).set(fields).where(eq(blogPosts.id, existing.id));
      postId = existing.id;
    } else {
      const [row] = await tx
        .insert(blogPosts)
        .values({ ...fields, status: options.status, createdAt: new Date(post.publishedAt), source: SOURCE, sourceId: post.sourceId })
        .returning({ id: blogPosts.id });
      postId = row!.id;
    }

    await tx.delete(blogPostCategories).where(eq(blogPostCategories.postId, postId));
    await tx.delete(blogPostTags).where(eq(blogPostTags.postId, postId));
    if (post.categorySlugs.length) {
      await tx.insert(blogPostCategories).values(
        post.categorySlugs.map((slug, position) => ({
          postId,
          categoryId: need(terms.categoryIdBySlug, slug, 'category'),
          isPrimary: position === 0,
          position,
        })),
      );
    }
    if (post.tagSlugs.length) {
      await tx.insert(blogPostTags).values(
        post.tagSlugs.map((slug, position) => ({ postId, tagId: need(terms.tagIdBySlug, slug, 'tag'), position })),
      );
    }
    return action;
  });
}
