import { lazy, type ReactNode } from 'react';
import { Route } from 'react-router-dom';

// Each page is its own chunk, fetched on first visit; `wrap` (App's `Protected`) holds the Suspense
// boundary. BlogPostForm carries the rich-text editor, so it must never be a static import.
const BlogPosts = lazy(() => import('./BlogPosts'));
const BlogPostForm = lazy(() => import('./BlogPostForm'));
const BlogCategories = lazy(() => import('./BlogCategories'));
const BlogTags = lazy(() => import('./BlogTags'));

/**
 * The blog's routes, so App.tsx needs one line for them. `wrap` is the app's own auth wrapper
 * (the same one the Content routes use).
 */
export function blogRoutes(wrap: (page: ReactNode) => ReactNode) {
  return (
    <>
      <Route path="/blog" element={wrap(<BlogPosts />)} />
      <Route path="/blog/categories" element={wrap(<BlogCategories />)} />
      <Route path="/blog/tags" element={wrap(<BlogTags />)} />
      <Route path="/blog/new" element={wrap(<BlogPostForm key="new" />)} />
      <Route path="/blog/:id" element={wrap(<BlogPostForm key="edit" />)} />
    </>
  );
}
