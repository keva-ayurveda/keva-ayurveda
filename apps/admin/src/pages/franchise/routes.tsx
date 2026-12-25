import { lazy, type ReactNode } from 'react';
import { Route } from 'react-router-dom';

// Own chunk, fetched on first visit; `wrap` (App's `Protected`) holds the Suspense boundary.
const FranchiseEnquiries = lazy(() => import('./FranchiseEnquiries'));

/**
 * Franchise enquiries (client module, see FRANCHISE.md): the page's route, so App.tsx needs one line for it.
 * `wrap` is the app's own auth wrapper (the same one the blog and yoga routes use).
 */
export function franchiseRoutes(wrap: (page: ReactNode) => ReactNode) {
  return <Route path="/appointments/franchise" element={wrap(<FranchiseEnquiries />)} />;
}
