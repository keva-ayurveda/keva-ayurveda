# CARIBOUELK API — Fastify.
#
# Build context is the REPO ROOT, not apps/api. The API imports @store/config,
# @store/core and @store/db, and those packages export raw TypeScript
# (`"exports": { ".": "./src/index.ts" }`) with no build step — so the whole pnpm
# workspace has to be present, and `tsx` executes the sources at runtime.
#
#   docker build -f apps/api/Dockerfile -t caribouelk-api .
#
# Node 22+ is REQUIRED, not just preferred, even though package.json says ">=20".
# @supabase/realtime-js calls WebSocketFactory.getWebSocketConstructor(), which
# throws "WebSocket not supported in this environment." when there is no global
# WebSocket. That global only became stable in Node 22 — on Node 20 the API
# crashes at boot in src/lib/supabase.ts the moment createClient() runs.
FROM node:22-slim

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

WORKDIR /app

COPY . .

# devDependencies are deliberately kept: `tsx` lives in apps/api devDependencies and
# is the runtime. `--prod` would strip it and the container would fail to start.
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=production

# Informational only. The server binds process.env.PORT (src/index.ts), which Render
# and Railway inject at runtime — it will not be 4000 there.
EXPOSE 4000

CMD ["pnpm", "--filter", "api", "start"]
