import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/*
 * The browser's Supabase client, used for sign-in only: every order, address and account call goes
 * to the commerce API with the session's access token. Loaded lazily (see `loadSupabase` in
 * lib/auth.ts) so supabase-js stays out of pages nobody signs in on.
 *
 * PKCE: Google sends the shopper back to /auth/callback?code=…, and this client exchanges the code
 * itself when it starts (detectSessionInUrl). The session lives in localStorage under a key
 * unique to this store.
 */
let client: SupabaseClient | null = null;

export function createSupabase(): SupabaseClient {
  if (client) return client;
  client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: "keva_auth",
    },
  });
  return client;
}
