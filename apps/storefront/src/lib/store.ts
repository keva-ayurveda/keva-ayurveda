import { createStoreApi } from "@store/storefront-kit";

/*
 * The shop's connection to the commerce engine: the API client, the on/off flag and the cart key,
 * shared by every shop page and the cart. Client components import this file, so keep it light: the
 * server-side catalogue reader lives in src/lib/catalog-source.ts.
 *
 * The shop is switched off unless NEXT_PUBLIC_STORE_ENABLED=true and the API and Supabase are
 * configured. Production on Vercel has none of these yet, so the clinic site keeps building and
 * the shop routes 404 until launch. Locally they live in apps/storefront/.env.development.local.
 */

/**
 * Dev only: opened on a phone (Wi-Fi IP or an ngrok tunnel), "localhost" in NEXT_PUBLIC_API_URL would mean the phone
 * itself, so the browser calls the API through this dev server instead (next.config.ts rewrites /__dev-api to the API).
 * Production builds and localhost browsing use NEXT_PUBLIC_API_URL unchanged; the server always does.
 */
function browserApiUrl(url: string): string {
  if (process.env.NODE_ENV !== "development" || typeof window === "undefined") return url;
  const apiIsLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);
  const pageIsLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  return apiIsLocal && !pageIsLocal ? `${window.location.origin}/__dev-api` : url;
}

/** The API address for this context (see browserApiUrl). */
export const API_URL = browserApiUrl(process.env.NEXT_PUBLIC_API_URL?.trim() ?? "");
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

export const STORE_ENABLED =
  process.env.NEXT_PUBLIC_STORE_ENABLED === "true" && !!API_URL && !!SUPABASE_URL && !!SUPABASE_ANON_KEY;

/**
 * Website bookings go to the admin's Appointments page (POST /v1/appointments) when
 * NEXT_PUBLIC_BOOKINGS_ENABLED=true and the API address is set. Separate from the shop switch so the
 * clinic can take bookings before the shop launches. Turn on the `appointments` feature flag in the
 * admin too, or the API refuses them and the form falls back to WhatsApp.
 */
export const BOOKINGS_ENABLED = process.env.NEXT_PUBLIC_BOOKINGS_ENABLED === "true" && !!API_URL;

/** Browser and server calls to the API (cart, checkout, serviceability, orders). */
export const storeApi = createStoreApi({
  baseUrl: API_URL,
  // Imported and admin-uploaded images are stored as absolute URLs; this only covers bare paths.
  mediaBaseUrl: process.env.NEXT_PUBLIC_MEDIA_URL?.trim() || (SUPABASE_URL ? `${SUPABASE_URL}/storage/v1/object/public/product-media` : ""),
});

/** localStorage key for the cart token, unique to this store. */
export const CART_STORAGE_KEY = "keva_cart";
