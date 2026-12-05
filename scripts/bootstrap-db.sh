#!/usr/bin/env bash
# Prepare a client's fresh Supabase database: migrations, RLS/trigger/storage SQL, seed, first staff owner.
# Run from the client repo root after .env has the Supabase values. Refuses to run on a non-empty database.
#   scripts/bootstrap-db.sh <owner-email>
# The owner password is read from OWNER_PASSWORD, or prompted for (hidden) when that is unset, so it
# never lands in shell history. Non-interactive: OWNER_PASSWORD='…' scripts/bootstrap-db.sh <email>
# (prefix the line with a space if your shell has HISTCONTROL=ignorespace / setopt HIST_IGNORE_SPACE).
set -euo pipefail
EMAIL="${1:-}"
[[ -n "$EMAIL" && $# -eq 1 ]] || {
  echo "Usage: [OWNER_PASSWORD=…] bootstrap-db.sh <owner-email>   (password is prompted for if unset)" >&2; exit 2; }
PASS="${OWNER_PASSWORD:-}"
if [[ -z "$PASS" ]]; then
  [[ -t 0 ]] || { echo "OWNER_PASSWORD is unset and stdin is not a terminal; set it in the environment." >&2; exit 2; }
  read -r -s -p "Password for $EMAIL: " PASS; echo
  read -r -s -p "Repeat password: " PASS2; echo
  [[ "$PASS" == "$PASS2" ]] || { echo "Passwords do not match." >&2; exit 2; }
  unset PASS2
fi
[[ ${#PASS} -ge 12 ]] || { echo "Owner password must be at least 12 characters (staff policy)." >&2; exit 2; }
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
# Passed through the environment, not argv, so it never appears in `ps`.
STAFF_PASSWORD="$PASS" pnpm --filter @store/db create-staff "$EMAIL" owner
unset PASS
echo "Database ready. Sign in to the admin as $EMAIL."
