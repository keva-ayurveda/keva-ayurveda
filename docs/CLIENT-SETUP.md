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

### Shipping carrier

`apps/api/src/lib/carrier.ts` books, labels, cancels and tracks parcels and answers checkout's PIN check through one
carrier per store. Fill one block; with neither, staff type the carrier and tracking number by hand and every valid PIN
counts as deliverable.

| Variable | Meaning |
|---|---|
| `SHIPPING_PROVIDER` | `shiprocket`, `delhivery` or `none`. Blank = whichever block is filled, Shiprocket first |
| `SHIPROCKET_EMAIL` / `SHIPROCKET_PASSWORD` | An **API user** (Shiprocket → Settings → API → Configure), not the owner login. Its token is renewed automatically |
| `SHIPROCKET_PICKUP_LOCATION` | The pickup address nickname in Shiprocket → Settings → Pickup Addresses, exactly |
| `SHIPROCKET_COURIER_ID` | Optional: force one courier. Blank = Shiprocket's recommended courier per order |
| `DELHIVERY_API_TOKEN` / `DELHIVERY_PICKUP_LOCATION` / `DELHIVERY_BASE_URL` | Delhivery direct; the pickup location must match the warehouse name exactly |
| `SHIPPING_WEBHOOK_TOKEN` | Shiprocket tracking pushes: a random string (`openssl rand -hex 24`), typed into Shiprocket → Settings → API → Webhooks as the token, with the URL `<API_BASE_URL>/webhooks/shipping` |
| `CARRIER_TRACKING_SYNC_MINUTES` | Tracking poll interval, default 30; 0 turns it off |

Each parcel keeps the carrier it was booked with (`fulfillments.carrier`, plus `carrier_ref` for Shiprocket's shipment
id), so a store that switches carrier keeps tracking its older parcels as long as the old credentials stay set.
Shiprocket: when its pickup request fails the booking still succeeds and the admin says to request the pickup in
Shiprocket's panel.

Tracking pushes are a nudge: the webhook only names the AWB, and the API re-reads the status from the carrier before it
changes an order, so the poller and the webhook share one set of rules. The URL must not contain "shiprocket", "sr" or
"kr" (Shiprocket rejects it), which is why the path is neutral. Without the token the endpoint answers 503 and the
poller alone keeps orders up to date.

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
`VITE_SUPABASE_ANON_KEY`. Replace `apps/admin/public/brand-logo.svg` with the client's mark, and
`apps/admin/public/brand-theme.css` with the client's colours and fonts (next section).

## Theme the admin

Every colour and both fonts in the admin come from CSS custom properties (tokens). The engine ships
`apps/admin/public/brand-theme.css` with comments only, so the admin uses its default look. A client repo
replaces that file, like the logo. No engine code changes. If an engine merge ever conflicts on it, keep the
client's version.

**How it wins.** `index.html` loads the file as a plain stylesheet; it is copied into the build, not bundled.
The engine keeps its defaults in a cascade layer (`@layer theme` in `src/admin.css`), and an unlayered rule
always beats a layered one, so the client file wins in `vite dev` (where the app CSS is injected after it) and
in the build alike. Write overrides in **`:root:root { }`**. The doubled selector also wins on specificity, so
the theme keeps working even if an engine change ever moves a token out of the layer. Only tokens are a
supported contract; class names can change between engine releases.

**Fonts.** Put an `@import` before any other rule and set `--sans` and `--display`. The admin's CSP
(`apps/admin/vercel.json`) allows Google Fonts and fonts served from the admin's own origin. The default fonts
stay linked in `index.html`; the browser downloads font files only for families actually used.

**Browser UI.** `<meta name="theme-color">` is set at startup from `--theme-color` (default: `--sidebar`).

| Token | Default | Used for |
|---|---|---|
| `--paper` | `#FAFAF9` | page background, table header row |
| `--surface` | `#FFFFFF` | cards, inputs, menus, dialogs |
| `--sand` | `#F1ECE3` | chips, pills, segmented control, skeleton base, hover fills |
| `--border` | `#D6D3D1` | solid borders on form controls, menus, groups |
| `--ink` | `#1C1917` | text; base of hairlines, neutral washes and shadows |
| `--muted` | `#6b6459` | secondary text, labels |
| `--accent` / `--accent-hover` | `#A16207` / `#845009` | primary buttons, links, selection, focus ring, active states |
| `--on-accent` | `#FFFFFF` | text on an accent fill |
| `--on-ink` | `#FFFFFF` | text on an ink fill (checked boxes, image overlays) |
| `--success` | `#3F7D5A` | active, paid, in stock, read |
| `--danger` | `#DC2626` | failed, out of stock, destructive actions |
| `--warning` | `#A16207` | needs attention: pending/draft badges, low stock, notices, open feed items |
| `--info` | `var(--accent)` | in flight / for information: delivered badge, callouts |
| `--row-hover` | `#FBF8F2` | table and feed row hover |
| `--skel-shine` | `#F8F5EF` | loading-skeleton highlight |
| `--scrim` | `rgba(12,10,9,.5)` | backdrop behind dialogs and search |
| `--sidebar` | `#151210` | sidebar, login and boot background |
| `--sidebar-text` / `-strong` / `-muted` | `#B9AE9C` / `#F1EADD` / `#7E7365` | sidebar text; wordmark and hairlines; footer and hints |
| `--sidebar-link` / `-link-hover` / `-link-active` | `#9C917F` / `#EDE4D5` / `#F7F1E6` | nav links by state |
| `--sidebar-accent` | `var(--accent)` | active-link bar, sign-out, login glow, boot spinner |
| `--sidebar-overlay` | `#FFFFFF` | hover/active washes on the sidebar (use a dark colour on a light sidebar) |
| `--chart-1` / `--chart-1-hover` | `var(--accent)` / `var(--accent-hover)` | dashboard series: line, area, columns, meters |
| `--theme-color` | `var(--sidebar)` | browser UI colour |
| `--sans` / `--display` | Montserrat / Maven Pro | body text / headings |
| `--shadow` | `var(--ink)` | tint of the `--sh-xs`…`--sh-lg` and `--sh-menu` shadows |
| `--sh-dialog` / `--sh-login` | black shadows | dialogs / login card |

Derived tokens follow the base colours through `color-mix()`, so a theme normally leaves them alone:
`--line` (ink 12%), `--line-soft` (ink 7%), `--ink-soft` (ink 62%), `--accent-wash`, `--warning-wash`,
`--info-wash` (10%), `--success-wash` (13%), `--danger-wash` (12%), `--chart-track` (chart-1 10%).

Not themed on purpose: product-colour swatches, the MFA QR code's white quiet zone, the printed shipping
label, the Google-style search preview, and the fixed content hues in the rich-text colour menu (its Ink,
Slate and Accent swatches do read `--ink`, `--muted` and `--accent`).

Example (a generic navy-and-blue brand):

```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@600;700&display=swap');

:root:root {
  --paper: #F7F8FA;  --surface: #FFFFFF;  --sand: #EEF1F6;  --border: #D5DAE3;
  --ink: #111827;    --muted: #4B5563;
  --accent: #1D4ED8; --accent-hover: #1E40AF;
  --success: #15803D; --warning: #92400E; --danger: #B91C1C;
  --sidebar: #0F172A; --sidebar-text: #CBD5E1; --sidebar-text-strong: #F1F5F9; --sidebar-text-muted: #94A3B8;
  --sidebar-link: #A7B3C6; --sidebar-link-hover: #E2E8F0; --sidebar-link-active: #FFFFFF; --sidebar-accent: #93C5FD;
  --row-hover: #F5F7FB; --skel-shine: #F6F8FB; --scrim: rgba(15, 23, 42, .5);
  --sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --display: 'Manrope', 'Inter', -apple-system, sans-serif;
}
```

Before handing over, check WCAG AA: `--ink` and `--muted` on `--paper` and `--surface` at 4.5:1, white
(`--on-accent`) on `--accent` at 4.5:1, the sidebar text tokens on `--sidebar` at 4.5:1, and `--chart-1` on
`--surface` at 3:1. Keep `--success` clearly apart from `--accent` when the brand colour is itself green, and
set `--warning` when the accent is not an attention colour (it defaults to amber, independent of the accent).

## MCP (`apps/mcp`)

`BRAND_NAME`, `STOREFRONT_URL` (required), optional `SHOP_BLURB` (one paragraph describing the store for the
shopping assistant), `FEATURE_SIZE_ADVISOR=true` for apparel stores (the `apparel` profile via `/new-client` turns it on) whose charts match `src/sizes.ts`.
Drop the client's mark into `apps/mcp/assets/brand-logo.(svg|webp|png)`.

## Render and Vercel

`render.yaml` is a template: replace `STORE` and `example.com`. Keep each service name stable once created.

## Day-one checklist (so handover is painless)

1. Domain registered at the client's own registrar; the API at `api.<clientdomain>`.
2. Razorpay, shipping carrier (Shiprocket or Delhivery), Resend, Meta and WhatsApp accounts opened in the client's business name.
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
