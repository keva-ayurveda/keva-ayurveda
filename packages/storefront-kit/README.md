# @store/storefront-kit

Headless storefront logic for client stores. No styling, no brand, no `process.env`: everything is passed in.
Each client repo builds its own UI on top of this.

```ts
import { createStoreApi, createCatalog } from '@store/storefront-kit';
import { CartProvider, useCart, openRazorpay } from '@store/storefront-kit/react';
import { createCachedCatalog, CATALOG_TAG } from '@store/storefront-kit/next';

export const api = createStoreApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL!, mediaBaseUrl: process.env.NEXT_PUBLIC_MEDIA_URL! });
export const catalog = createCatalog({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  brandName: 'Acme',
});
export const cached = createCachedCatalog(catalog); // tagged, purged by the API on admin writes
```

| Entry | Contents |
|---|---|
| `.` | `createStoreApi` (cart, checkout, orders, account, wishlist, reviews, newsletter, CMS pages, journal), `createCatalog` (Supabase reads with the anon key), SEO text helpers, `stockMessage`, `getVariantStock`, JSON-LD builders (`productJsonLd`, `breadcrumbJsonLd`, shipping and return policy from `CommerceTerms`), `buildGoogleFeed` |
| `./react` | `CartProvider` / `useCart` (optimistic quantities, analytics via `@store/analytics`), `openRazorpay` |
| `./next` | Cache tags (`catalog`, `product:<h>`, `collection:<h>`, `featured`), 60 s backstop, `createCachedCatalog` |

Rules: no brand strings or policy numbers in here (pass them via config); structured-data terms must match the client's published policy pages.
Not covered yet: wishlist provider, Supabase OTP auth, checkout page flow (use `api.checkout` + `openRazorpay`).
