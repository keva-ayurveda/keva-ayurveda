/**
 * Blog: the Admin API types from docs/plans/blog-contract.md and the TanStack Query hooks the blog
 * screens use. Every mutation invalidates every blog query, so a renamed category or a merged tag
 * is right everywhere it is shown (lists, filters, the post editor) without each page knowing.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SLUG_MAX, slugify as coreSlugify } from '@store/core';
import { api } from './api';
import { SITE_HOST } from './brand';

// ---------- contract types ----------

export type BlogTerm = { slug: string; name: string };

export type BlogPostStatus = 'draft' | 'published';

export type AdminPostInput = {
  title: string;
  /** Generated from the title when omitted. 409 on a duplicate, or if changed after first publish. */
  slug?: string;
  /** Sanitised on save. */
  body: string;
  excerpt?: string | null;
  /** Must be a store media URL. */
  coverImage?: string | null;
  coverAlt?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  status: BlogPostStatus;
  /** ISO. Set to now on first publish when omitted. */
  publishedAt?: string | null;
  /** In order. */
  categoryIds: string[];
  /** Defaults to categoryIds[0]. */
  primaryCategoryId?: string | null;
  /** In order. */
  tagIds: string[];
};

export type AdminPostRow = {
  id: string;
  slug: string;
  title: string;
  status: BlogPostStatus;
  publishedAt: string | null;
  updatedAt: string;
  primaryCategory: BlogTerm | null;
};

export type AdminPost = AdminPostRow &
  Omit<AdminPostInput, 'title' | 'slug' | 'status' | 'publishedAt'> & { source: string | null };

export type AdminPostList = {
  items: AdminPostRow[];
  page: number;
  perPage: number;
  total: number;
  pageCount: number;
};

export type BlogCategory = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  position: number;
};
export type BlogCategoryWithCount = BlogCategory & { postCount: number };

export type BlogTag = { id: string; slug: string; name: string };
export type BlogTagWithCount = BlogTag & { postCount: number };

export type PostListParams = {
  page: number;
  perPage: number;
  q?: string;
  status?: BlogPostStatus | '';
  /** A category id. */
  category?: string;
  /** A tag id. */
  tag?: string;
};

// ---------- helpers ----------

/** The storefront address of a post. The host comes from the build environment (lib/brand.ts). */
export function blogPostUrl(slug: string): string {
  return `https://${SITE_HOST}/blog/${slug}`;
}

/** Lowercase words joined by single hyphens. `typing` keeps a trailing hyphen so one can be typed. */
export function slugify(s: string, typing = false): string {
  const out = coreSlugify(s);
  if (!typing || !out || out.length >= SLUG_MAX) return out;
  // While typing, a separator just typed stays as a trailing hyphen, so "summer-" can become "summer-sale".
  const tail = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().slice(-1);
  return /[a-z0-9]/.test(tail) ? out : `${out}-`;
}

/** HTTP status of a failed request. lib/api.ts throws `Error("<status>: <body>")`. */
export function errorStatus(e: unknown): number | null {
  const m = /^(\d{3}):/.exec(e instanceof Error ? e.message : String(e));
  return m ? Number(m[1]) : null;
}

/** The API's own wording for a failed request when it sent one, else the raw error. */
export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const body = raw.replace(/^\d{3}:\s*/, '');
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object') {
      const o = parsed as Record<string, unknown>;
      if (typeof o.message === 'string' && o.message) return o.message;
      // A rejected field: `{ error: 'invalid', field }` or `{ error: 'invalid', details: { fieldErrors } }`.
      if (typeof o.field === 'string') return `The value for “${o.field}” was not accepted.`;
      const fields = (o.details as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors;
      if (fields && typeof fields === 'object') {
        const lines = Object.entries(fields)
          .filter(([, msgs]) => Array.isArray(msgs) && msgs.length > 0)
          .map(([field, msgs]) => `${field}: ${msgs!.join(', ')}`);
        if (lines.length) return lines.join('; ');
      }
      if (typeof o.error === 'string' && o.error) return o.error;
    }
  } catch {
    // not JSON: show what came back
  }
  return body || raw;
}

/**
 * For endpoints the contract gives no response body for (category/tag PATCH, tag merge): lib/api.ts
 * parses every non-204 answer as JSON, so an empty 200 would read as a failure. It is a success.
 */
async function noBody(p: Promise<unknown>): Promise<void> {
  try {
    await p;
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
  }
}

function query(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// ---------- query keys ----------

const ROOT = ['blog'] as const;
export const blogKeys = {
  all: ROOT,
  posts: (p: PostListParams) => [...ROOT, 'posts', p] as const,
  post: (id: string) => [...ROOT, 'post', id] as const,
  categories: [...ROOT, 'categories'] as const,
  tags: (q: string) => [...ROOT, 'tags', q] as const,
};

// ---------- posts ----------

export function useBlogPosts(params: PostListParams) {
  return useQuery({
    queryKey: blogKeys.posts(params),
    queryFn: () => api.get<AdminPostList>(`/v1/admin/blog/posts${query(params)}`),
    // Keep the current page on screen while the next page or a new filter loads.
    placeholderData: keepPreviousData,
  });
}

export function useBlogPost(id: string | undefined) {
  return useQuery({
    queryKey: blogKeys.post(id ?? ''),
    queryFn: () => api.get<AdminPost>(`/v1/admin/blog/posts/${id}`),
    enabled: !!id,
  });
}

export function useCreateBlogPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminPostInput) => api.post<AdminPost>('/v1/admin/blog/posts', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

export function useUpdateBlogPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<AdminPostInput> }) =>
      api.patch<AdminPost>(`/v1/admin/blog/posts/${id}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

export function useDeleteBlogPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/v1/admin/blog/posts/${id}`),
    onSuccess: (_d, id) => {
      // Drop the deleted post rather than refetching it into a 404.
      qc.removeQueries({ queryKey: blogKeys.post(id) });
      return qc.invalidateQueries({ queryKey: blogKeys.all });
    },
  });
}

// ---------- categories ----------

export function useBlogCategories() {
  return useQuery({
    queryKey: blogKeys.categories,
    queryFn: () => api.get<BlogCategoryWithCount[]>('/v1/admin/blog/categories'),
  });
}

export type CategoryCreate = { name: string; slug?: string; description?: string };
export type CategoryPatch = { name?: string; slug?: string; description?: string; position?: number };

export function useCreateBlogCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CategoryCreate) => api.post<BlogCategory>('/v1/admin/blog/categories', body),
    onSuccess: (created) => {
      // Listed at once (the post editor selects it straight away); the refetch then confirms.
      qc.setQueryData<BlogCategoryWithCount[]>(blogKeys.categories, (old) =>
        old && !old.some((c) => c.id === created.id) ? [...old, { ...created, postCount: 0 }] : old,
      );
      return qc.invalidateQueries({ queryKey: blogKeys.all });
    },
  });
}

export function useUpdateBlogCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CategoryPatch }) =>
      noBody(api.patch<unknown>(`/v1/admin/blog/categories/${id}`, body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

/** Save a new order: one PATCH per category whose position changed. */
export function useReorderBlogCategories() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (changes: { id: string; position: number }[]) => {
      for (const c of changes) {
        await noBody(api.patch<unknown>(`/v1/admin/blog/categories/${c.id}`, { position: c.position }));
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

/** 409 when posts use the category and no `reassignTo` is given. */
export function useDeleteBlogCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reassignTo }: { id: string; reassignTo?: string }) =>
      api.del<void>(`/v1/admin/blog/categories/${id}${query({ reassignTo })}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

// ---------- tags ----------

export function useBlogTags(q = '') {
  return useQuery({
    queryKey: blogKeys.tags(q),
    queryFn: () => api.get<BlogTagWithCount[]>(`/v1/admin/blog/tags${query({ q })}`),
    placeholderData: keepPreviousData,
  });
}

/** Returns the existing tag when one with the same slug exists. */
export function useCreateBlogTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; slug?: string }) => api.post<BlogTag>('/v1/admin/blog/tags', body),
    onSuccess: (created) => {
      qc.setQueryData<BlogTagWithCount[]>(blogKeys.tags(''), (old) =>
        old && !old.some((t) => t.id === created.id) ? [...old, { ...created, postCount: 0 }] : old,
      );
      return qc.invalidateQueries({ queryKey: blogKeys.all });
    },
  });
}

export function useUpdateBlogTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { name?: string; slug?: string } }) =>
      noBody(api.patch<unknown>(`/v1/admin/blog/tags/${id}`, body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

export function useDeleteBlogTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/v1/admin/blog/tags/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}

/** Posts tagged `id` move to `intoId`; `id` is deleted. */
export function useMergeBlogTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, intoId }: { id: string; intoId: string }) =>
      noBody(api.post<unknown>(`/v1/admin/blog/tags/${id}/merge`, { intoId })),
    onSuccess: () => qc.invalidateQueries({ queryKey: blogKeys.all }),
  });
}
