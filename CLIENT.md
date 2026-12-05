# Keva Ayurveda

| | |
|---|---|
| Slug | keva-ayurveda |
| Site | https://www.kevaayurveda.com (API `api.kevaayurveda.com`, admin `admin.kevaayurveda.com`, MCP `mcp.kevaayurveda.com`) |
| Order numbers | KEVA-1001 |
| Catalogue profile | health (`CATALOG_PROFILE`; edit `CATALOG_PROFILE_JSON` to reshape) |
| Engine base | 7945f92 (remote `engine`; update with `git fetch engine && git merge engine/main`) |
| Storefront | `apps/storefront`: the existing clinic site (Next 16), on Vercel team KEVA (`keva3`), project `keva-ayurveda` |
| Year-1 hosting | Our Supabase + Render; migrate to the client's own accounts at handover |

## Day-one checklist
- [x] Vercel project Root Directory set to `apps/storefront` (KEVA team project, 5 Dec 2026)
- [ ] DNS for api/admin/mcp subdomains at the client's registrar
- [ ] Supabase project created (GitHub integration OFF); URL, publishable key, secret key, pooler DATABASE_URL in `.env`
- [ ] `pnpm install && scripts/bootstrap-db.sh <owner-email> <password>`
- [ ] Razorpay, Delhivery, Resend, Meta, WhatsApp accounts in Keva's name; medicine-category approval from Razorpay and the carrier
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
