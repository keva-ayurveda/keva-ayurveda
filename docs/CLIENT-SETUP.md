# Setting the engine up for a client

Everything store-specific is an environment variable or a file the client owns. Nothing in `apps/api`,
`apps/admin`, `apps/mcp` or `packages/*` needs editing.

## API (`apps/api`)

| Variable | Meaning | Default |
|---|---|---|
| `BRAND_NAME` | Display name in emails, sender, vendor default, seller default | `Store` |
| `BRAND_SITE_URL` | Public storefront origin (email links, Meta event URLs) | `http://localhost:3000` |
| `BRAND_LOGO_URL` | Public https logo for emails (~128px); blank = wordmark only | blank |
| `BRAND_EMAIL_TAGLINE` | Footer line under emails, e.g. `7-day returns · Made in India` | blank |
| `BRAND_COLOR_INK` / `_ACCENT` / `_BG` | Email colours | `#1C1917` / `#A16207` / `#FAFAF9` |
| `ORDER_NUMBER_PREFIX` / `ORDER_NUMBER_START` | `ORD-1001` style order numbers | `ORD` / `1001` |
| `EMAIL_FROM` | Sender, on a Resend-verified domain | `BRAND_NAME <orders@host>` |

Seller-of-record, GST, COD, shipping and returns are edited by staff in the admin's Settings page (stored in the
`settings` table), not in env.

## Admin (`apps/admin`), build time

`VITE_BRAND_NAME`, `VITE_SITE_URL`, optional `VITE_DEFAULT_PRODUCT_TYPE`, `VITE_DEFAULT_WEIGHT_GRAMS` (default 500) and `VITE_DEFAULT_PARCEL_CM` (`length,breadth,height`, default `20,15,10`) for new products, plus the usual `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`. Replace `apps/admin/public/brand-logo.svg` with the client's mark. The product editor models variants as colourway × size (+ fabric); catalogues that don't fit that shape need a client-side extension.

## MCP (`apps/mcp`)

`BRAND_NAME`, `STOREFRONT_URL` (required), optional `SHOP_BLURB` (one paragraph describing the store for the
shopping assistant), `FEATURE_SIZE_ADVISOR=true` for apparel stores whose charts match `src/sizes.ts`.
Drop the client's mark into `apps/mcp/assets/brand-logo.(svg|webp|png)`.

## Render and Vercel

`render.yaml` is a template: replace `STORE` and `example.com`. Keep each service name stable once created.

## Day-one checklist (so handover is painless)

1. Domain registered at the client's own registrar; the API at `api.<clientdomain>`.
2. Razorpay, Delhivery, Resend, Meta and WhatsApp accounts opened in the client's business name.
3. One Supabase project per client. Do not connect Supabase's GitHub integration (it blocks transfers).
4. Secrets in the client's password-manager vault; nothing in git.

## Creating a client repo (keeps engine updates mergeable)

Do not use GitHub's "Use this template": it drops the shared history, so later engine merges fail.

```bash
git clone git@github.com:TheCoderHouse/commerce-engine.git <client>
cd <client>
git remote rename origin engine
git remote add origin git@github.com:<owner>/<client>.git   # create the empty repo first
git push -u origin main
# later, to take engine fixes:
git fetch engine && git merge engine/main
```

Add the client's `apps/storefront/` and brand assets in their own commits, and never edit engine folders there.
