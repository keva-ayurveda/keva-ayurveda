#!/usr/bin/env bash
# Create a client repo from the engine: clone with shared history, brand it, generate secrets.
# Does NOT touch Supabase, Render, Vercel or GitHub unless --create-repo is passed.
#
#   scripts/new-client.sh --slug acme --name "Acme Co" --domain acme.com \
#       [--prefix ACM] [--owner TheCoderHouse] [--profile generic|apparel|jewellery|furniture|beauty|health] [--dir ~/Developer/CODERHOUSE] [--create-repo]
set -euo pipefail

# SSH host alias (~/.ssh/config) that pins the thecoderhouse-group key; see docs/CLIENT-SETUP.md.
SSH_HOST="${CLIENT_SSH_HOST:-github.com-coderhouse}"
ENGINE_REMOTE="${ENGINE_REMOTE:-git@${SSH_HOST}:TheCoderHouse/commerce-engine.git}"
DIR="${HOME}/Developer/CODERHOUSE"; OWNER="TheCoderHouse"; PROFILE=generic; CREATE=false
SLUG=""; NAME=""; DOMAIN=""; PREFIX=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --slug) SLUG="$2"; shift 2;; --name) NAME="$2"; shift 2;; --domain) DOMAIN="$2"; shift 2;;
    --prefix) PREFIX="$2"; shift 2;; --owner) OWNER="$2"; shift 2;; --dir) DIR="$2"; shift 2;;
    --profile) PROFILE="$2"; shift 2;; --create-repo) CREATE=true; shift;;
    *) echo "Unknown arg: $1" >&2; exit 2;;
  esac
done
[[ -n "$SLUG" && -n "$NAME" && -n "$DOMAIN" ]] || { echo "Need --slug --name --domain" >&2; exit 2; }
[[ "$SLUG" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "slug must be lowercase letters, digits, dashes" >&2; exit 2; }
[[ "$DOMAIN" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "domain must be a bare host like acme.com" >&2; exit 2; }
if [[ -z "$PREFIX" ]]; then PREFIX="$(echo "$SLUG" | tr -d '-' | cut -c1-3 | tr '[:lower:]' '[:upper:]')"; fi
TARGET="${DIR}/${SLUG}"
[[ ! -e "$TARGET" ]] || { echo "$TARGET already exists; refusing to overwrite" >&2; exit 1; }

# Substitute `key: K\n value: <old>` pairs in render.yaml.
setyaml() { K="$1" V="$2" perl -0pi -e 's/(key: \Q$ENV{K}\E\n\s+value: ).*/$1$ENV{V}/g' render.yaml; }
# Set KEY=value in .env (the line must exist in .env.example).
setenv() { K="$1" V="$2" perl -pi -e 's/^\Q$ENV{K}\E=.*/$ENV{K}=$ENV{V}/' .env; }
secret() { openssl rand -hex 32; }

mkdir -p "$DIR"
git clone --quiet "$ENGINE_REMOTE" "$TARGET"
cd "$TARGET"
git remote rename origin engine
# Commits in client repos are authored by the agency account, not whoever's global git config is active.
git config user.name "${CLIENT_GIT_NAME:-thecoderhouse-group}"
git config user.email "${CLIENT_GIT_EMAIL:-322550661+thecoderhouse-group@users.noreply.github.com}"
ENGINE_SHA="$(git rev-parse --short HEAD)"

# ---- render.yaml: names, domains, brand ----
perl -pi -e "s/STORE-/${SLUG}-/g; s/example\\.com/${DOMAIN}/g" render.yaml
setyaml BRAND_NAME "\"${NAME}\""
setyaml ORDER_NUMBER_PREFIX "${PREFIX}"
setyaml CATALOG_PROFILE "${PROFILE}"
[[ "$PROFILE" == apparel ]] && setyaml FEATURE_SIZE_ADVISOR '"true"'

# ---- local .env with generated secrets (gitignored) ----
cp .env.example .env
setenv BRAND_NAME "$NAME"; setenv VITE_BRAND_NAME "$NAME"
setenv BRAND_SITE_URL "https://${DOMAIN}"; setenv VITE_SITE_URL "https://${DOMAIN}"
setenv ORDER_NUMBER_PREFIX "$PREFIX"
setenv EMAIL_FROM "${NAME} <orders@${DOMAIN}>"
setenv MCP_SERVICE_SECRET "$(secret)"; setenv MCP_SIGNING_SECRET "$(secret)"
setenv WHATSAPP_VERIFY_TOKEN "$(secret)"
setenv CATALOG_PROFILE "$PROFILE"
[[ "$PROFILE" == apparel ]] && setenv FEATURE_SIZE_ADVISOR true
printf '\nREVALIDATE_SECRET=%s\n' "$(secret)" >> .env

# ---- CLIENT.md: the per-client record (no secrets) ----
cat > CLIENT.md <<MD
# ${NAME}

| | |
|---|---|
| Slug | ${SLUG} |
| Domain | ${DOMAIN} (API \`api.${DOMAIN}\`, admin \`admin.${DOMAIN}\`, MCP \`mcp.${DOMAIN}\`) |
| Order numbers | ${PREFIX}-1001 |
| Catalogue profile | ${PROFILE} (\`CATALOG_PROFILE\`; edit \`CATALOG_PROFILE_JSON\` to reshape) |
| Engine base | ${ENGINE_SHA} (remote \`engine\`; update with \`git fetch engine && git merge engine/main\`) |
| Year-1 hosting | Our Supabase + Render; migrate to the client's own accounts at handover |

## Day-one checklist
- [ ] Domain at the client's registrar; DNS for api/admin/mcp subdomains
- [ ] Supabase project created (GitHub integration OFF); URL, publishable key, secret key, pooler DATABASE_URL in \`.env\`
- [ ] \`pnpm install && scripts/bootstrap-db.sh\` (migrate, SQL, seed, staff)
- [ ] Razorpay, Shiprocket (or Delhivery), Resend, Meta, WhatsApp accounts in the client's name
- [ ] Render blueprint created from this repo; secrets pasted from \`.env\`
- [ ] Admin logo and theme replaced (\`apps/admin/public/brand-logo.svg\`, \`brand-theme.css\`), MCP logo (\`apps/mcp/assets\`)
- [ ] Storefront built in \`apps/storefront\` on \`@store/storefront-kit\`
- [ ] Seller details, GST, COD and shipping set in admin Settings
MD

git add -A
git commit -q -m "chore(client): configure for ${NAME}"

if $CREATE; then
  gh repo create "${OWNER}/${SLUG}" --private >/dev/null
  git remote add origin "git@${SSH_HOST}:${OWNER}/${SLUG}.git"
  git push -u origin main
  echo "GitHub: https://github.com/${OWNER}/${SLUG} (private)"
else
  echo "GitHub repo not created. When ready, rerun with --create-repo semantics by hand: gh repo create ${OWNER}/${SLUG} --private && git remote add origin git@${SSH_HOST}:${OWNER}/${SLUG}.git && git push -u origin main"
fi

echo
echo "Client repo: $TARGET"
echo "Next: create the Supabase project, fill SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY / DATABASE_URL in $TARGET/.env,"
echo "then run: scripts/bootstrap-db.sh <owner-email>   (prompts for the owner password)"
