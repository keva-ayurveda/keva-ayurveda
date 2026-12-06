# Commerce Engine

An industry-neutral e-commerce backend and back-office (apparel, jewellery, furniture, beauty, electronics, anything you ship in a parcel), built for Indian stores (INR, GST, Razorpay, Shiprocket or Delhivery): catalogue, cart, checkout (Razorpay), orders,
returns, shipping (Shiprocket or Delhivery), email / WhatsApp / SMS notifications, reviews, a staff admin panel, and MCP
connectors so a store's owner and shoppers can use it from an AI assistant. Industry vocabulary comes from a
*catalogue profile* (see `docs/CLIENT-SETUP.md`), not from code.

Each client store is **its own repo, created from this one**, with a fully custom storefront built on top.
The engine never contains a client's name, colours, copy or domain: those come from environment variables
and the client's own `apps/storefront`.

## What is in here

```
apps/
  api/      Node + Fastify: commerce API, webhooks, notifications   (engine: do not edit in a client repo)
  admin/    React + Vite: staff back-office                          (engine)
  mcp/      Remote MCP server: admin, shop and account connectors    (engine)
packages/
  db/       Drizzle schema, migrations, SQL (RLS, storage), seed     (engine)
  core/     Domain types, adapter interfaces, pure pricing logic     (engine)
  config/   Env schema, shared tsconfig / tailwind preset            (engine)
  sdk/      Typed API client                                         (engine)
  analytics/, ui/                                                    (engine defaults)
docs/       Setup, auth and performance notes
```

A client repo adds `apps/storefront/` (their UI) and any client-only packages. See
[`docs/CLIENT-SETUP.md`](./docs/CLIENT-SETUP.md) for the environment variables that make it theirs, and
[`CLAUDE.md`](./CLAUDE.md) for the rules that keep engine updates mergeable.

## Quick start

```bash
npm i -g pnpm@9
pnpm install
cp .env.example .env        # fill in values
pnpm db:migrate && pnpm db:seed
pnpm dev
pnpm -r typecheck
```
