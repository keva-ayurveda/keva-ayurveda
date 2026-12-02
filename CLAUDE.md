# CLAUDE.md — Commerce Engine

Rules for working in this repo and in any client repo created from it.

## The one rule: the engine knows no client

- Never hard-code a store name, domain, colour, price, policy number or copy in `apps/api`, `apps/admin`,
  `apps/mcp` or `packages/*`. Read it from the environment (`apps/api/src/lib/brand.ts`,
  `apps/admin/src/lib/brand.ts`, `apps/mcp/src/env.ts`) or from the `settings` table.
- Vertical-specific behaviour (apparel sizing, custom print) is behind a flag, default off.
- New behaviour a client wants goes behind config or a flag, or into that client's `apps/storefront`.

## In a client repo

- Engine folders (`apps/api`, `apps/admin`, `apps/mcp`, `packages/*`) are **read-only**. Edit them only here,
  in the engine, then pull the change into clients with `git fetch engine && git merge engine/main`.
- Client work lives in `apps/storefront/` and the client's `brand/` assets.
- Third-party accounts (Razorpay, Delhivery, domain, email, Meta, WhatsApp) belong to the client's own
  business from day one; secrets are never committed.

## Commands

`pnpm -r typecheck` · `pnpm --filter mcp test` · `pnpm db:generate` / `db:migrate` / `db:seed`
