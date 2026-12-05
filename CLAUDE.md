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

## In a client repo

- Engine folders (`apps/api`, `apps/admin`, `apps/mcp`, `packages/*`) are **read-only**. Edit them only here,
  in the engine, then pull the change into clients with `git fetch engine && git merge engine/main`.
- Client work lives in `apps/storefront/` and the client's `brand/` assets.
- Third-party accounts (Razorpay, Delhivery, domain, email, Meta, WhatsApp) belong to the client's own
  business from day one; secrets are never committed.

## Commands

`pnpm -r typecheck` · `pnpm --filter mcp test` · `pnpm db:generate` / `db:migrate` / `db:seed`
