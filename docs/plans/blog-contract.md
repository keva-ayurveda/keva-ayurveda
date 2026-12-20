# Blog build contract

Shared by everyone building the blog. The full plan is `docs/plans/2026-12-05-blog-migration.md`.
Do not change these shapes without updating this file.

## Tables

Defined in `packages/db/src/schema-blog.ts` (already written): `blog_posts`, `blog_categories`,
`blog_tags`, `blog_post_categories`, `blog_post_tags`.

## Public API (`apps/api/src/routes/blog.ts`)

```ts
type BlogTerm = { slug: string; name: string };

type BlogPostSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  coverAlt: string | null;
  publishedAt: string;          // ISO
  readingMinutes: number | null;
  primaryCategory: BlogTerm | null;
};

// GET /v1/blog/posts?page=1&perPage=12   (perPage max 50; only published; newest first)
type BlogPostList = { items: BlogPostSummary[]; page: number; perPage: number; total: number; pageCount: number };

// GET /v1/blog/posts/:slug   (404 unless published)
type BlogPostDetail = {
  post: BlogPostSummary & {
    body: string;               // sanitised HTML
    seoTitle: string | null;
    seoDescription: string | null;
    updatedAt: string;
  };
  categories: BlogTerm[];       // ordered by position; primary first
  tags: BlogTerm[];             // ordered by position
  related: BlogPostSummary[];   // up to 4
};

// GET /v1/blog/slugs   (for the sitemap) → { slug: string; updatedAt: string }[]
// GET /v1/blog/categories   (sitemap) → { slug; name; postCount; updatedAt }[]  (only categories with published posts)
// GET /v1/blog/categories/:slug?page=&perPage=
//   → { category: { slug; name; description: string | null }, items: PostSummary[], page, perPage, total, pageCount }  (404: no such category)
// GET /v1/blog/tags/:slug   → { slug; target: "/category/<slug>" | "/blog" }  (404: no such tag; old tag URLs only)
```

Related posts score: shared primary category 3, each other shared category 2, each shared tag 1;
highest first, then newest; fill with latest posts if fewer than 4 score above 0.

## Admin API (permissions `blog.read` / `blog.publish` / `blog.delete`, tab `blog`, audited; see docs/staff-access.md)

```
GET    /v1/admin/blog/posts?page=&perPage=&q=&status=&category=&tag=
       → { items: AdminPostRow[], page, perPage, total, pageCount }
GET    /v1/admin/blog/posts/:id      → AdminPost
POST   /v1/admin/blog/posts          body AdminPostInput → AdminPost (201)
PATCH  /v1/admin/blog/posts/:id      body Partial<AdminPostInput> → AdminPost
DELETE /v1/admin/blog/posts/:id      → 204

GET    /v1/admin/blog/categories     → (BlogCategory & { postCount: number })[]
POST   /v1/admin/blog/categories     body { name, slug?, description? } → BlogCategory (201)
PATCH  /v1/admin/blog/categories/:id body { name?, slug?, description?, position? }
DELETE /v1/admin/blog/categories/:id?reassignTo=<id>   409 if posts use it and no reassignTo

GET    /v1/admin/blog/tags?q=        → (BlogTag & { postCount: number })[]
POST   /v1/admin/blog/tags           body { name, slug? } → BlogTag (201; returns the existing tag if the slug exists)
PATCH  /v1/admin/blog/tags/:id       body { name?, slug? }
DELETE /v1/admin/blog/tags/:id       → 204
POST   /v1/admin/blog/tags/:id/merge body { intoId } → 200 (posts move to intoId; :id is deleted)
```

```ts
type AdminPostInput = {
  title: string;
  slug?: string;                 // generated from title when omitted; 409 on duplicate;
                                 // 409 if changed after the post was first published
  body: string;                  // sanitised on save
  excerpt?: string | null;
  coverImage?: string | null;    // must be a store media URL
  coverAlt?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  status: 'draft' | 'published';
  publishedAt?: string | null;   // set to now on first publish when omitted
  categoryIds: string[];         // in order
  primaryCategoryId?: string | null;  // defaults to categoryIds[0]
  tagIds: string[];              // in order
};
type AdminPostRow = { id, slug, title, status, publishedAt, updatedAt, primaryCategory: BlogTerm | null };
type AdminPost = AdminPostRow & Omit<AdminPostInput, 'title'|'slug'|'status'|'publishedAt'> & { source: string | null };
type BlogCategory = { id, slug, name, description: string | null, position: number };
type BlogTag = { id, slug, name };
```

## Storefront

- `/blog` (12 per page, `?page=n`) and `/blog/[slug]`. No trailing slash.
- Author is the constant "KevaTeam" in storefront config.
- Redirect file: `apps/storefront/src/content/redirects.json`, an array of `{ "from": string, "to": string }`.
  `from` has no trailing slash and no host.

## Safety rules for all builders

- Never write to any database: no `db:migrate`, no `db:sql`, no importer `--apply`. `.env` points at a real
  project. Generating migration files and running unit tests is fine.
- Do not commit. Do not touch files outside your stated scope; other people are editing the repo at the
  same time, and `apps/storefront` has unrelated uncommitted work (diseases, campaigns).
- Edits to existing engine files (`apps/api`, `apps/admin`, `packages/*`) must be one-line hooks; list each
  one in your report so it goes into `BLOG.md`.
