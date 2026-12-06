import type { ReactNode } from 'react';
import { Route } from 'react-router-dom';
import Consultations from './Consultations';

/**
 * The Consultations routes, so App.tsx needs one line for them. `wrap` is the app's own auth
 * wrapper (the same one the blog routes use).
 */
export function consultationRoutes(wrap: (page: ReactNode) => ReactNode) {
  return <Route path="/consultations" element={wrap(<Consultations />)} />;
}
