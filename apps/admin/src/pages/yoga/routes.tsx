import type { ReactNode } from 'react';
import { Route } from 'react-router-dom';
import YogaCourses from './YogaCourses';
import YogaCourseForm from './YogaCourseForm';
import YogaPayments from './YogaPayments';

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
