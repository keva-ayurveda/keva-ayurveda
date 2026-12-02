# CARIBOUELK — Custom Commerce

Monorepo for the CARIBOUELK storefront + admin, replacing Shopify.
Design docs live in [`/docs`](./docs/index.html); the design system is in
[`/design-system/caribouelk/MASTER.md`](./design-system/caribouelk/MASTER.md).

## Structure

```
apps/
  storefront/   Next.js (App Router) — customer storefront (SSR/ISR)
  admin/        React + Vite — back-office
  api/          Node + Fastify — commerce API + webhooks
packages/
  config/       shared tsconfig, eslint, tailwind preset, env schema
  core/         domain types + adapter interfaces + pure logic
  db/           Drizzle schema, migrations, seed
  ui/           design tokens + shared components
  sdk/          typed API client
  analytics/    GA4 / Meta Pixel / consent helpers
```

## Getting started

```bash
corepack disable            # avoid corepack shim issues; use npm-global pnpm
npm i -g pnpm@9             # if pnpm is missing
pnpm install
cp .env.example .env        # fill in values
pnpm dev                    # runs storefront, admin, api
```

See [`docs/06-implementation.html`](./docs/06-implementation.html) for the full build checklist.
