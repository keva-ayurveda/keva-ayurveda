# CARIBOUELK MCP server (remote connector for the store admin's Claude).
# Build context is the repo root, same as the API: `docker build -f apps/mcp/Dockerfile .`
# Node 22 to match the API image. tsx is the runtime, so devDependencies stay installed.
FROM node:22-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter mcp...
ENV NODE_ENV=production
EXPOSE 4100
CMD ["pnpm", "--filter", "mcp", "start"]
