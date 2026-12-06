---
name: new-client
description: Create a new client e-commerce repo from the commerce engine (clone with shared history, brand it, generate secrets, render.yaml, CLIENT.md) and walk the user through the manual Supabase/Render/accounts steps. Use when the user says "new client", "start a store for <client>", "/new-client".
---

# /new-client

Creates a client repo from `~/Developer/commerce-engine`. The user creates Supabase projects and Render services themselves; this skill never does that and never touches production.

## 1. Collect inputs (ask only what's missing, in one question)

- **slug**: lowercase, dashes (`acme`). Used for the repo, folder and Render service names. Never rename later.
- **name**: display name (`Acme Co`).
- **domain**: bare host the client owns (`acme.com`). API, admin and MCP go on `api.`, `admin.`, `mcp.` subdomains.
- **prefix** (optional, 2-4 letters for order numbers; default first 3 letters of slug), **industry profile** (`generic` default, `apparel`, `jewellery`, `furniture`, `beauty`, `health`; `apparel` also enables the size advisor), **GitHub owner** (default `TheCoderHouse`).

## 2. Create the repo

```bash
~/Developer/commerce-engine/scripts/new-client.sh --slug <slug> --name "<name>" --domain <domain> [--prefix X] [--profile <id>] [--owner O]
```

Default location is `~/Developer/CODERHOUSE/<slug>`. It clones the engine with shared history (remote `engine`), fills `render.yaml`, writes a gitignored `.env` with generated secrets, writes `CLIENT.md`, and commits. It refuses if the folder exists.

Creating the GitHub repo is outward-facing: ask the user first, then rerun with `--create-repo` semantics by running the printed `gh repo create ... --private --source . --remote origin --push` command. No branches; work on `main`.

## 3. Hand the user their manual steps

Tell them, in this order (details in the repo's `CLIENT.md` and `docs/CLIENT-SETUP.md`):
1. Create the Supabase project (GitHub integration OFF, or transfer breaks). Region close to customers.
2. Put these in the client's `.env`: `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_ANON_KEY` (publishable key), `SUPABASE_SERVICE_ROLE_KEY` (secret key), `DATABASE_URL` (pooler string).
3. When `.env` is filled, run `pnpm install && scripts/bootstrap-db.sh <owner-email>` (it prompts for the owner password, 12+ characters; or set `OWNER_PASSWORD` in the environment, never as an argument) in the client repo (migrations, RLS/storage SQL, seed, first owner). It refuses on a non-empty database. Note: run it only on the user's go-ahead, since it writes to their database.
4. Render: New → Blueprint → pick the client repo; paste the secrets with "Add from .env". Service names are fixed from `render.yaml`.
5. Client-owned accounts from day 1: domain, Razorpay, shipping carrier (Shiprocket or Delhivery), Resend, Meta, WhatsApp.
6. Replace `apps/admin/public/brand-logo.svg`, `apps/admin/public/brand-theme.css` (colours and fonts, see docs/CLIENT-SETUP.md "Theme the admin") and `apps/mcp/assets/brand-logo.*`; set seller, GST, COD, shipping in admin Settings.

## 4. Build the storefront

Custom UI per client in `apps/storefront/`, on `@store/storefront-kit` (`packages/storefront-kit/README.md`). Never edit engine folders (`apps/api`, `apps/admin`, `apps/mcp`, `packages/*`) in a client repo; fixes go to the engine, then `git fetch engine && git merge engine/main` in each client. Client-preference features (e.g. custom print) live only in that client's repo.

## Rules

- Never print or commit secrets; `.env` is gitignored. Don't paste its contents into chat.
- Don't create Supabase/Render/Vercel resources or accounts.
- After creating the repo, summarise: path, URLs the user must point DNS at, and the first unchecked item of `CLIENT.md`.
