import type { ReactNode } from 'react';
import { Route } from 'react-router-dom';
import BlogPosts from './BlogPosts';
import BlogPostForm from './BlogPostForm';
import BlogCategories from './BlogCategories';
import BlogTags from './BlogTags';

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
