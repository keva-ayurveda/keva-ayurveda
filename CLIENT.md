# Keva Ayurveda

| | |
|---|---|
| Slug | keva-ayurveda |
| Site | https://www.kevaayurveda.com (API `api.kevaayurveda.com`, admin `admin.kevaayurveda.com`, MCP `mcp.kevaayurveda.com`) |
| Order numbers | KEVA-1001 |
| Catalogue profile | health (`CATALOG_PROFILE`; edit `CATALOG_PROFILE_JSON` to reshape) |
| Engine base | e8cad3f (remote `engine`; update with `git fetch engine && git merge engine/main`) |
| Storefront | `apps/storefront`: the existing clinic site (Next 16), on Vercel team KEVA (`keva3`), project `keva-ayurveda` |
| Year-1 hosting | Our Supabase + Render; migrate to the client's own accounts at handover |

## Day-one checklist
- [x] Vercel project Root Directory set to `apps/storefront` (KEVA team project, 5 Dec 2026)
- [ ] DNS for api/admin/mcp subdomains at the client's registrar
- [ ] Supabase project created (GitHub integration OFF); URL, publishable key, secret key, pooler DATABASE_URL in `.env`
- [ ] `pnpm install && scripts/bootstrap-db.sh <owner-email>` (prompts for the owner password, 12+ characters)
- [ ] Razorpay, Shiprocket (API user + pickup address), Resend, Meta, WhatsApp accounts in Keva's name; medicine-category approval from Razorpay and the carrier
- [ ] Render blueprint created from this repo; secrets pasted from `.env`
- [ ] Admin logo (`apps/admin/public/brand-logo.svg`), MCP logo (`apps/mcp/assets`)
- [ ] Shop pages built in `apps/storefront` on `@store/storefront-kit`
- [ ] Seller details, GST rate for medicines, COD and shipping set in admin Settings

## Repo layout vs the Keva Platform Plan (TRD §3)

The plan's TRD was written before the commerce engine was chosen. The structure is the same
(pnpm + Turborepo, apps/ + packages/, TypeScript-source packages); the names follow the engine so engine
updates keep merging cleanly. Do not rename engine folders.

| TRD §3 name | In this repo | Owner |
|---|---|---|
| `apps/web` | `apps/storefront` | Keva (edit here) |
| `apps/admin`, `apps/api` | same | Engine (read-only here) |
| — | `apps/mcp` (AI connectors) | Engine |
| `apps/mobile` | not created yet (phase 2) | Keva |
| `packages/contracts` | types and pure logic in `packages/core`; request schemas in `apps/api` | Engine |
| `packages/api-client` | `packages/sdk`, `packages/storefront-kit` | Engine |
| `packages/tokens`, `ui-web` | `packages/ui`, `packages/config/tailwind-preset.cjs` | Engine |
| `packages/utils` | money and helpers in `packages/core`, `packages/storefront-kit` | Engine |
| `packages/config` (lint/tsconfig) | `tsconfig.base.json`, `.dependency-cruiser.cjs` at the root; `packages/config` holds the server env schema | Engine |
| `supabase/` migrations | `packages/db/migrations`, `packages/db/sql` | Engine |
| `tooling/` (WordPress import, redirect checker) | not created yet | Keva |

## Where new work goes

- Keva-only UI, pages and content: `apps/storefront/`.
- Keva-only scripts (WordPress/WooCommerce import, redirect checker): a new `tooling/` workspace here.
- Anything another client could use (API routes, admin screens, schema, SDK): build it in
  `~/Developer/commerce-engine`, behind config if it is optional, then `git fetch engine && git merge engine/main`.
- Before every push: `pnpm check` (typecheck, lint, tests, architecture boundaries). CI runs the same plus a
  secret scan.

## Security: what code cannot do (platform plan 04)

Code-side controls are in the engine (RLS on every table, payment binding, staff MFA and
permissions, audit log, headers, log redaction, consent-by-default analytics, CI gates). These
need a person, and each is a launch blocker unless marked otherwise:

- [ ] Supabase Auth: MFA (TOTP) enabled; password min 12 + leaked-password check; staff session
      time-box 12 h, inactivity 30 min; refresh-token reuse detection on; OTP send/verify limits
      and CAPTCHA on OTP send
- [ ] Supabase: run the Security Advisor after `bootstrap-db.sh` (expect no `rls_disabled_in_public`);
      PITR on; first restore drill recorded
- [ ] Check no duplicate `payments.provider_payment_id` before migration 0001 (empty DB: n/a)
- [ ] Render: `NEWSLETTER_UNSUBSCRIBE_SECRET` generated; `REDIS_URL` set before running 2+ API
      instances; confirm `TRUST_PROXY_HOPS` by logging `req.ips` once in production
- [ ] Owner accounts held by Keva; every staff member enrols TOTP at first admin sign-in
- [ ] Storefront: cookie banner calling `setConsent()` before any GA4/Pixel/PostHog tag;
      `initAnalytics({ sensitiveCatalog: true, pixelExcludePaths: [...] })` (see `packages/analytics`)
- [ ] Storefront CSP: watch the Report-Only header on staging for a week, then enforce it
      (`apps/storefront/next.config.ts`); raise HSTS to 2 years + preload after that
- [ ] Vercel Firewall rules for www and admin; admin on its own Vercel project
- [ ] Legal sign-off L-01 to L-06 (DPDP, AYUSH telemedicine, Drugs and Cosmetics online sale,
      advertising claims) and privacy notice live — Keva's counsel, not us
- [ ] Should: upgrade drizzle-orm (>=0.45.2), zod (v4) and react-router (v7) to clear the high
      advisories `pnpm audit` reports
