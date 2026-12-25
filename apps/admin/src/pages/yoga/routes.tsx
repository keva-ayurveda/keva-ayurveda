import { lazy, type ReactNode } from 'react';
import { Route } from 'react-router-dom';

// Each page is its own chunk, fetched on first visit; `wrap` (App's `Protected`) holds the Suspense boundary.
const YogaCourses = lazy(() => import('./YogaCourses'));
const YogaCourseForm = lazy(() => import('./YogaCourseForm'));
const YogaPayments = lazy(() => import('./YogaPayments'));

/**
 * Yoga (client module, see YOGA.md): the yoga routes, so App.tsx needs one line for them. `wrap` is
 * the app's own auth wrapper (the same one the blog routes use).
 */
export function yogaRoutes(wrap: (page: ReactNode) => ReactNode) {
  return (
    <>
      <Route path="/yoga" element={wrap(<YogaCourses />)} />
      <Route path="/yoga/payments" element={wrap(<YogaPayments />)} />
      <Route path="/yoga/courses/new" element={wrap(<YogaCourseForm key="new" />)} />
      <Route path="/yoga/courses/:id" element={wrap(<YogaCourseForm key="edit" />)} />
    </>
  );
}
