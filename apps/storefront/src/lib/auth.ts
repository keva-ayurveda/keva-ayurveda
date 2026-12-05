import type { GetSupabase } from "@store/storefront-kit/react";

/** Lazy Supabase client for the kit's auth hooks; the ~50 kB chunk loads on first use. */
export const loadSupabase: GetSupabase = () => import("./supabase").then((m) => m.createSupabase());

export const LOGIN_PATH = "/account/login";
export const CALLBACK_PATH = "/auth/callback";

/** Which sign-in methods the Supabase project has switched on (its public settings endpoint). */
export interface AuthProviders {
  google: boolean;
  phone: boolean;
  email: boolean;
}

export async function fetchAuthProviders(): Promise<AuthProviders> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { external?: Partial<AuthProviders> };
    return { google: !!data.external?.google, phone: !!data.external?.phone, email: data.external?.email !== false };
  } catch {
    // Unknown: offer email, which works whenever Supabase is up.
    return { google: false, phone: false, email: true };
  }
}
