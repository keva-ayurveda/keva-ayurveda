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
| `CATALOG_PROFILE` | Product editor vocabulary: `generic`, `apparel`, `jewellery`, `furniture`, `beauty`, `health` | `generic` |
| `CATALOG_PROFILE_JSON` | Optional JSON merged over the preset (see below) | blank |
| `EMAIL_FROM` | Sender, on a Resend-verified domain | `BRAND_NAME <orders@host>` |

Seller-of-record, GST, COD, shipping and returns are edited by staff in the admin's Settings page (stored in the
`settings` table), not in env.

## Catalogue profile (any industry)

The database and API are industry-neutral. A product has up to **three variant option axes**, named per
store, plus a price, SKU and stock per variant. A *catalogue profile* decides what the product editor calls
those axes and what it suggests:

| Axis | Role in the editor | Apparel | Jewellery | Furniture | Beauty | Health |
|---|---|---|---|---|---|---|
| 1 | one row per value, own price/stock/SKU | Size | Size | Size | Size (ml) | Pack size |
| 2 | group that owns its images (optional) | Colour | Metal | Finish | Variant | Variant |
| 3 | extra attribute of the group (optional) | Fabric | Stone | Material | - | - |

Presets live in `packages/core/src/catalog-profiles/`; pick one with `CATALOG_PROFILE`. To reshape without code,
set `CATALOG_PROFILE_JSON`, e.g. `{"options":[{"name":"Volume","suggestions":["50 ml","100 ml"]}],"types":["Perfume"]}`
(an `options` array replaces the preset's axes; a store can define just one). The profile also sets product-type and
tag suggestions, category attributes (metafields), and the default weight and parcel size used for shipping.
A catalogue that needs more than three axes or per-variant data beyond this needs a client-side extension.

## Admin (`apps/admin`), build time

`VITE_BRAND_NAME`, `VITE_SITE_URL` plus the usual `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`. Replace `apps/admin/public/brand-logo.svg` with the client's mark.

## MCP (`apps/mcp`)

`BRAND_NAME`, `STOREFRONT_URL` (required), optional `SHOP_BLURB` (one paragraph describing the store for the
shopping assistant), `FEATURE_SIZE_ADVISOR=true` for apparel stores (the `apparel` profile via `/new-client` turns it on) whose charts match `src/sizes.ts`.
Drop the client's mark into `apps/mcp/assets/brand-logo.(svg|webp|png)`.

## Render and Vercel

`render.yaml` is a template: replace `STORE` and `example.com`. Keep each service name stable once created.

## Day-one checklist (so handover is painless)

1. Domain registered at the client's own registrar; the API at `api.<clientdomain>`.
2. Razorpay, Delhivery, Resend, Meta and WhatsApp accounts opened in the client's business name.
3. One Supabase project per client. Do not connect Supabase's GitHub integration (it blocks transfers).
4. Secrets in the client's password-manager vault; nothing in git.

## GitHub identity (always the agency account)

Pushes go over SSH through a host alias that pins the `thecoderhouse-group` key, so they cannot be made as any
other account. One-time setup on a machine:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_coderhouse -C thecoderhouse-group   # add this .pub to the account
# ~/.ssh/config
Host github.com-coderhouse
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_coderhouse
    IdentitiesOnly yes
    AddKeysToAgent yes
    UseKeychain yes
```

Remotes use `git@github.com-coderhouse:<owner>/<repo>.git`. Commit authorship is separate: set `user.email` to the
account's GitHub noreply address (`/new-client` does this in client repos).

## Creating a client repo (keeps engine updates mergeable)

Do not use GitHub's "Use this template": it drops the shared history, so later engine merges fail.

```bash
git clone git@github.com-coderhouse:TheCoderHouse/commerce-engine.git <client>
cd <client>
git remote rename origin engine
git remote add origin git@github.com:<owner>/<client>.git   # create the empty repo first
git push -u origin main
# later, to take engine fixes:
git fetch engine && git merge engine/main
```

Add the client's `apps/storefront/` and brand assets in their own commits, and never edit engine folders there.
