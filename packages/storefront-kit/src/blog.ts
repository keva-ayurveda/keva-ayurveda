/**
 * Blog: shapes returned by the public blog API (`apps/api/src/routes/blog.ts`) and the client for
 * them. The contract lives in docs/plans/blog-contract.md; change both together.
 */

export interface BlogTerm {
  slug: string;
  name: string;
}

export interface BlogPostSummary {
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  coverAlt: string | null;
  /** ISO date-time. */
  publishedAt: string;
  readingMinutes: number | null;
  primaryCategory: BlogTerm | null;
}

export interface BlogPostList {
  items: BlogPostSummary[];
  page: number;
  perPage: number;
  total: number;
  pageCount: number;
}

export interface BlogPost extends BlogPostSummary {
  /** HTML, sanitised by the API when the post was saved. */
  body: string;
  seoTitle: string | null;
  seoDescription: string | null;
  /** ISO date-time. */
  updatedAt: string;
}

export interface BlogPostDetail {
  post: BlogPost;
  /** In position order, primary first. */
  categories: BlogTerm[];
  /** In position order. */
  tags: BlogTerm[];
  /** Up to 4. */
  related: BlogPostSummary[];
}

export interface BlogSlug {
  slug: string;
  updatedAt: string;
}

/** A category that has published posts. `updatedAt` is its newest post's. */
export interface BlogCategorySummary {
  slug: string;
  name: string;
  postCount: number;
  updatedAt: string;
}

/** One category page: the category (with its intro, if an editor wrote one) and a page of its posts. */
export interface BlogCategoryPage extends BlogPostList {
  category: BlogTerm & { description: string | null };
}

/** Where an old WordPress tag URL goes: `/category/<slug>` or `/blog`. */
export interface BlogTagTarget {
  slug: string;
  target: string;
}

/** Cache tags for the storefront's blog reads; the API purges these names when a post is saved. ASCII only. */
export const BLOG_TAG = 'blog';
export const blogPostTag = (slug: string) => `blog:${slug}`;

type Request = <T>(path: string) => Promise<T>;

/** Built by `createStoreApi` with its own `request`, so base URL and error handling are shared. */
export function createBlogApi(request: Request) {
  return {
    /** Published posts, newest first. `perPage` is capped at 50 by the API. */
    list: (page = 1, perPage = 12) => request<BlogPostList>(`/v1/blog/posts?page=${page}&perPage=${perPage}`),
    /** One published post with its terms and related posts. Rejects with `status: 404` when there is none. */
    get: (slug: string) => request<BlogPostDetail>(`/v1/blog/posts/${encodeURIComponent(slug)}`),
    /** Every published slug, for the sitemap. */
    slugs: () => request<BlogSlug[]>('/v1/blog/slugs'),
    /** Categories with published posts, for the sitemap. */
    categories: () => request<BlogCategorySummary[]>('/v1/blog/categories'),
    /** A category and a page of its posts. Rejects with `status: 404` when there is no such category. */
    category: (slug: string, page = 1, perPage = 12) =>
      request<BlogCategoryPage>(`/v1/blog/categories/${encodeURIComponent(slug)}?page=${page}&perPage=${perPage}`),
    /** Where an old tag URL redirects to. Rejects with `status: 404` for an unknown tag. */
    tagTarget: (slug: string) => request<BlogTagTarget>(`/v1/blog/tags/${encodeURIComponent(slug)}`),
  };
}
