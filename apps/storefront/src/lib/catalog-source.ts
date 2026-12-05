import { createCatalog } from "@store/storefront-kit";

/*
 * Read-only catalogue (active products and published collections) through Supabase RLS.
 *
 * Server-side only: imported by src/lib/catalog.ts, never by a client component. It lives apart from
 * src/lib/store.ts because the cart and checkout components import that file, and creating the
 * catalogue there pulled supabase-js and the HTML sanitiser into every page's browser bundle.
 */
export const catalog = createCatalog({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "",
  brandName: "Keva",
});
