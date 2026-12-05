import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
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
    {/* One stroke weight and a 16px default for every icon in the admin; they inherit currentColor. */}
    <LucideProvider strokeWidth={1.75} size={16}>
      <App />
    </LucideProvider>
  </StrictMode>,
);
