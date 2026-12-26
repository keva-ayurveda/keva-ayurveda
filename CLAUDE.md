# CLAUDE.md — Commerce Engine

Rules for working in this repo and in any client repo created from it.

## The one rule: the engine knows no client

- Never hard-code a store name, domain, colour, price, policy number or copy in `apps/api`, `apps/admin`,
  `apps/mcp` or `packages/*`. Read it from the environment (`apps/api/src/lib/brand.ts`,
  `apps/admin/src/lib/brand.ts`, `apps/mcp/src/env.ts`) or from the `settings` table.
- Client-preference features (for example custom print / design-your-own) do **not** belong in the engine at all:
  they live in that client's own repo. Apparel size advice is the one vertical exception and is behind
  `FEATURE_SIZE_ADVISOR`, default off.
- The engine is industry-neutral: any store type (apparel, jewellery, furniture, beauty, electronics...). Industry vocabulary
  (option axis names, suggestions, product types, attributes) lives in a catalogue profile
  (`packages/core/src/catalog-profile.ts`, chosen by `CATALOG_PROFILE`), never in code paths. Add a preset there instead of
  hard-coding wording in the admin or API.
- New behaviour a client wants goes into that client's repo, or behind config if every client could use it.
- Input validation (email, phone, PIN, GSTIN, HSN, SKU, slug, money, dates) has one source: `packages/core/src/validation.ts`,
  read by the API (`apps/api/src/lib/validators.ts`), the storefront and the admin (`apps/admin/src/lib/field-attrs.ts`).
  Never add an inline regex to a form or a route; extend the core module and its tests (`docs/validation.md`).
- A whole feature a store can switch on or off (for example cash on delivery) is a feature flag: declare it in
  `packages/core/src/feature-flags.ts` (opt-in, `defaultEnabled: false`), check it in the API with
  `isFeatureEnabled()`/`loadFeatureFlags()` (`apps/api/src/lib/feature-flags.ts`), and seed its row (off) in a migration.
  Only the developer flips a flag, directly in the `feature_flags` table (`docs/feature-flags.md`); the admin has no flag
  switch and the API no write route for flags. The storefront reads `GET /v1/features` only to decide what to show; the
  API enforces.

## In a client repo

- Engine folders (`apps/api`, `apps/admin`, `apps/mcp`, `packages/*`) are **read-only**. Edit them only here,
  in the engine, then pull the change into clients with `git fetch engine && git merge engine/main`.
- Client work lives in `apps/storefront/` and the client's `brand/` assets.
- Keva: appointments are Keva-owned, not engine (decided 24 Dec 2026). Change them here and mark the change; see
  `APPOINTMENTS.md`.
- Keva: consent recording (the `consents` table, codes on bookings and orders, WhatsApp STOP/START) is Keva-owned
  too (24 Dec 2026). Mark changes; see `CONSENT.md`.
- Keva: the Swarnabindu dates editor (admin Content > Swarnabindu, `/v1/swarnabindu`) is Keva-owned (25 Dec 2026);
  see `SWARNABINDU.md`.
- Third-party accounts (Razorpay, Shiprocket/Delhivery, domain, email, Meta, WhatsApp) belong to the client's own
  business from day one; secrets are never committed.

## Architecture boundaries (enforced by `pnpm boundaries` in CI)

- `packages/*` never import from `apps/*`, and apps never import each other's source.
- Browser-facing code (`apps/storefront`, `apps/admin`, and the client-side packages `storefront-kit`, `ui`, `sdk`,
  `analytics`, `core`) never imports `@store/db` or `@store/config`. Those hold DB access and server secrets.
- `@store/core` depends on no other internal package, so pricing maths is identical on client and server.
- Every `@store/*` import must be declared in that workspace's `package.json`.
- The rules live in `.dependency-cruiser.cjs`. Change a rule there, not with an ignore comment.

## Commands

`pnpm check` runs everything CI runs (typecheck, lint, test, boundaries) · `pnpm test` · `pnpm boundaries` ·
`pnpm db:generate` / `db:migrate` / `db:seed`. Node 22 (`.nvmrc`).

CI is `.github/workflows/ci.yml`: the same checks plus a gitleaks secret scan, on every PR and push to `main`.
