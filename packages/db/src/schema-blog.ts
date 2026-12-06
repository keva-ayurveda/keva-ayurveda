/**
 * Blog tables (Keva-owned; see BLOG.md). Kept in their own file so engine merges into
 * schema.ts only ever touch the one re-export line there.
 *
 * Posts link to any number of categories and tags. The author is a storefront constant, not
 * a column. `legacyPath` is the post's old WordPress path and feeds the redirect file.
 */
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  primaryKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const blogPosts = pgTable(
  'blog_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The URL: /blog/<slug>. Locked by the admin API once the post is published. */
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    /** Sanitised HTML. */
    body: text('body').notNull().default(''),
    excerpt: text('excerpt'),
    coverImage: text('cover_image'),
    coverAlt: text('cover_alt'),
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    /** 'draft' | 'published' */
    status: text('status').notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    readingMinutes: integer('reading_minutes'),
    /** Import bookkeeping: 'wordpress' + the WordPress post id. Null for posts written in admin. */
    source: text('source'),
    sourceId: text('source_id'),
    /** Old WordPress path without trailing slash, e.g. /2026/10/03/<slug>. */
    legacyPath: text('legacy_path'),
  },
  (t) => ({
    listIdx: index('blog_posts_status_published_idx').on(t.status, t.publishedAt),
    sourceUq: uniqueIndex('blog_posts_source_uq').on(t.source, t.sourceId),
  }),
);

export const blogCategories = pgTable('blog_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const blogTags = pgTable('blog_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const blogPostCategories = pgTable(
  'blog_post_categories',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => blogPosts.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => blogCategories.id, { onDelete: 'restrict' }),
    /** Exactly one per post (enforced by the admin API); listed first. */
    isPrimary: boolean('is_primary').notNull().default(false),
    /** Order of the post's categories; drives Article.articleSection order. */
    position: integer('position').notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.postId, t.categoryId] }),
    byCategory: index('blog_post_categories_category_idx').on(t.categoryId, t.postId),
  }),
);

export const blogPostTags = pgTable(
  'blog_post_tags',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => blogPosts.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => blogTags.id, { onDelete: 'cascade' }),
    /** Order of the post's tags; drives Article.keywords order. */
    position: integer('position').notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.postId, t.tagId] }),
    byTag: index('blog_post_tags_tag_idx').on(t.tagId, t.postId),
  }),
);
