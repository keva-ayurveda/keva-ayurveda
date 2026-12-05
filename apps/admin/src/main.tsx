import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './admin.css';
import { syncThemeColor } from './lib/theme';

// After the CSS import, so the app's tokens and the client's public/brand-theme.css are both in place.
syncThemeColor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
