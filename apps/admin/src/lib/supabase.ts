import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Admin browser client (publishable/anon key). `null` until env is configured.
 *
 * The staff session lives in sessionStorage, not the default localStorage: it is scoped to one
 * tab and cleared when that tab closes, so a staff token is not left on a shared or unattended
 * machine, and an XSS bug has a smaller window (one live tab) to lift it than a token that
 * persists across browser restarts. The cost is signing in (and passing MFA) again per tab.
 */
export const supabase =
  url && anon
    ? createClient(url, anon, {
        auth: {
          storage: window.sessionStorage,
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : null;
