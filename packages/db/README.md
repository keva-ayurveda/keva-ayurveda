# @store/db

Drizzle schema (Backend §4) + RLS/trigger/storage SQL.

## Apply to Supabase

1. Set `DATABASE_URL` in the root `.env` (Supabase → Settings → Database → pooler string).
2. Generate + push the table schema:
   ```bash
   pnpm db:generate      # creates SQL migrations from src/schema.ts
   pnpm db:migrate       # applies them to DATABASE_URL
   ```
3. Apply the supplemental SQL (RLS, triggers, storage) — via `psql` or the Supabase SQL editor:
   ```bash
   psql "$DATABASE_URL" -f sql/00_functions.sql
   psql "$DATABASE_URL" -f sql/01_rls.sql
   psql "$DATABASE_URL" -f sql/02_storage.sql
   ```
4. Seed reference data:
   ```bash
   pnpm db:seed
   ```

RLS in `sql/01_rls.sql` is a representative set — extend to every table before launch
(Security doc §18.2 gate).
