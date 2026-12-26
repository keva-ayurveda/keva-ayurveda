import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/*
 * The browser's Supabase client, used for sign-in only: every order, address and account call goes
 * to the commerce API with the session's access token. Loaded lazily (see `loadSupabase` in
 * lib/auth.ts) so supabase-js stays out of pages nobody signs in on.
 *
 * PKCE: Google sends the shopper back to /auth/callback?code=…, and this client exchanges the code
 * itself when it starts (detectSessionInUrl).
 *
 * The session lives in sessionStorage, as in the admin: it lasts until the tab closes, so a refresh
 * token is never left on a shared or lost device. The Google round trip stays in the same tab, so the
 * PKCE verifier survives it.
 */
const SESSION_KEY = "keva_auth";

/** Sessions saved by builds before 26 Dec 2026 were in localStorage: remove what they left behind. */
function dropOldSession() {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(SESSION_KEY)) window.localStorage.removeItem(key);
    }
  } catch {
    /* storage blocked: nothing was saved there either */
  }
}

let client: SupabaseClient | null = null;

export function createSupabase(): SupabaseClient {
  if (client) return client;
  if (typeof window !== "undefined") dropOldSession();
  client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: SESSION_KEY,
      storage: typeof window === "undefined" ? undefined : window.sessionStorage,
    },
  });
  return client;
}
