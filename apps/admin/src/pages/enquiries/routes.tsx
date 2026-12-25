import { lazy, type ReactNode } from 'react';
import { Route } from 'react-router-dom';

// Own chunk, fetched on first visit; `wrap` (App's `Protected`) holds the Suspense boundary.
const Enquiries = lazy(() => import('./Enquiries'));

/**
 * Enquiries (client module, see FRANCHISE.md): the page's route, so App.tsx needs one line for it.
 * `wrap` is the app's own auth wrapper.
 */
export function enquiryRoutes(wrap: (page: ReactNode) => ReactNode) {
  return <Route path="/appointments/enquiries" element={wrap(<Enquiries />)} />;
}
