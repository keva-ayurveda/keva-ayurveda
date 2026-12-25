import './instrument'; // Sentry first: before React and the app, so an error at startup is reported too.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import * as Sentry from '@sentry/react';
import App from './App';
import './admin.css';
import { LucideProvider } from 'lucide-react';
import { syncThemeColor } from './lib/theme';
import { installInlineValidation } from './lib/inline-validation';

// After the CSS import, so the app's tokens and the client's public/brand-theme.css are both in place.
syncThemeColor();
installInlineValidation();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* A render error anywhere shows this line instead of a blank page, and reaches Sentry with the component stack. */}
    <Sentry.ErrorBoundary fallback={<div className="center">Something went wrong. Reload the page; if it keeps happening, tell the developer.</div>}>
      {/* One stroke weight and a 16px default for every icon in the admin; they inherit currentColor. */}
      <LucideProvider strokeWidth={1.75} size={16}>
        <App />
      </LucideProvider>
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
