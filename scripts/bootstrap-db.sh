#!/usr/bin/env bash
# Prepare a client's fresh Supabase database: migrations, RLS/trigger/storage SQL, seed, first staff owner.
# Run from the client repo root after .env has the Supabase values. Refuses to run on a non-empty database.
#   scripts/bootstrap-db.sh <owner-email> <owner-password>
set -euo pipefail
EMAIL="${1:-}"; PASS="${2:-}"
[[ -n "$EMAIL" && -n "$PASS" ]] || { echo "Usage: bootstrap-db.sh <owner-email> <owner-password>" >&2; exit 2; }
[[ -f .env ]] || { echo "Run from the client repo root (no .env here)" >&2; exit 1; }
set -a; source .env; set +a
for v in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY DATABASE_URL; do
  [[ -n "${!v:-}" ]] || { echo "$v is empty in .env" >&2; exit 1; }
done
TABLES="$(pnpm --silent --filter @store/db exec node -e "
const postgres=require('postgres');const sql=postgres(process.env.DATABASE_URL);
sql\`select count(*)::int as n from information_schema.tables where table_schema='public'\`.then(r=>{console.log(r[0].n);return sql.end()}).catch(e=>{console.error(e.message);process.exit(1)})")"
[[ "$TABLES" == "0" ]] || { echo "Database has $TABLES public tables (or is unreachable); refusing to bootstrap." >&2; exit 1; }
pnpm db:migrate
pnpm db:sql
pnpm db:seed
pnpm --filter @store/db create-staff "$EMAIL" "$PASS" owner
echo "Database ready. Sign in to the admin as $EMAIL."
