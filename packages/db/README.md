# @store/db

Drizzle schema (Backend §4) + RLS/trigger/storage SQL.

## Apply to Supabase

1. Set `DATABASE_URL` in the root `.env` (Supabase → Settings → Database → pooler string).
2. Generate + push the table schema:
   ```bash
   pnpm db:generate      # creates SQL migrations from src/schema.ts
   pnpm db:migrate       # applies them to DATABASE_URL
   ```
3. Apply the supplemental SQL (functions, RLS, storage, grants) in order:
   ```bash
   pnpm db:sql           # runs sql/00_functions.sql, 01_rls.sql, 02_storage.sql, 03_hardening.sql … 09_least_privilege.sql
   ```
   All files are idempotent; re-run `pnpm db:sql` after every new migration. `08_indexes.sql` holds the
   covering indexes for foreign keys and hot sort columns (add one there for every new foreign key).
4. Seed reference data:
   ```bash
   pnpm db:seed
   ```

For a fresh client database, `scripts/bootstrap-db.sh <owner-email>` does steps 2–4 and creates the
first owner. It reads the owner password from `OWNER_PASSWORD`, or prompts for it (hidden) when that
is unset, so the password never sits in shell history. It refuses to run on a non-empty database.

## Security model

- **Every public table has RLS on.** `node scripts/check-rls.mjs` (from the repo root, no database
  needed) fails if a table created in `migrations/` has no `enable row level security` in `sql/`.
  Run it in CI; when you add a table, add its `alter table … enable row level security` (and any
  read policy) to `sql/01_rls.sql`.
- **anon / authenticated are read-only.** `sql/09_least_privilege.sql` leaves them SELECT on the public catalogue tables only; `sql/03_hardening.sql` revokes insert/update/delete/truncate
  from both roles on every table (and for future tables), so all writes go through the API (Drizzle
  as owner, or the service-role key). The one exception is `profiles` (full_name, phone,
  marketing_opt_in) for the signed-in owner of the row. Add a re-grant there only with a matching policy.
- **No staff write policies.** Staff read via `public.is_staff()`; staff writes go through the API,
  which enforces roles and writes the audit log.
- **`audit_log` is append-only** for every role (trigger), including the owner and service role.
- **Storage** buckets have size and MIME limits (images 5 MB, no SVG; invoices/labels PDF 10 MB).

## Connection pool

The client in `src/index.ts` opens at most `DB_POOL_MAX` connections per process (default 8) and closes
ones idle for 20 s. Supabase's session-mode pooler serves 15 clients in total across every process, so a
local API must stay small: put `DB_POOL_MAX=3` in your `.env`. If the API logs
`max clients reached in session mode`, something is holding too many connections, or the project's pool
size needs raising in the Supabase dashboard (or the API moved to the transaction pooler on port 6543,
which the client already supports because it never uses prepared statements).
