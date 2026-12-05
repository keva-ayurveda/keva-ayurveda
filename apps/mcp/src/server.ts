import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { env } from './env';
import { oauthRoutes, readBearer, RESOURCE_METADATA } from './oauth';
import { buildServer } from './tools';
import { buildShopServer } from './shop-tools';

/**
 * Three MCP endpoints:
 *
 *   POST /mcp           store admin — OAuth (staff), 22 tools incl. 5 audited low-risk writes
 *   POST /shop/mcp      shoppers, no sign-in — browse, size, delivery, track, cart link
 *   POST /account/mcp   shoppers, OAuth (email code + consent) — the above plus own orders/wishlist
 */

/**
 * Logging: a copy of apps/api/src/lib/log-redact.ts (this service has no workspace dependencies on
 * purpose — keep the two in step). The request line is method, path without the query string,
 * route template, id and client address: OAuth redirects carry codes, state and PKCE values in the
 * query, and none of it belongs in a log. `redact` covers objects a handler logs itself.
 */
const SENSITIVE_KEYS = ['otp', 'token', 'phone', 'email', 'password', 'secret', 'accessToken', 'refreshToken'];
const loggerOptions = {
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-cart-token"]',
      'res.headers["set-cookie"]',
      ...SENSITIVE_KEYS,
      ...SENSITIVE_KEYS.map((k) => `*.${k}`),
    ],
    censor: '[redacted]',
  },
  serializers: {
    req(req: FastifyRequest) {
      const q = req.url.indexOf('?');
      return {
        method: req.method,
        url: q === -1 ? req.url : req.url.slice(0, q),
        route: req.routeOptions?.url,
        id: req.id,
        remoteAddress: req.ip,
      };
    },
  },
};

/**
 * Which X-Forwarded-For entry is the caller (same rule as the API's lib/trust-proxy.ts). Trusting
 * every hop let a caller pick its own `req.ip` by sending a forged header, which made the per-IP
 * limits on /shop/mcp optional. TRUST_PROXY_HOPS counts proxies from the server outwards; Render
 * has one, the production default. A function, because Fastify 5.12+ reads a bare number as
 * "trust nothing".
 */
function trustProxyFromEnv(): false | ((addr: string, hop: number) => boolean) {
  const raw = process.env.TRUST_PROXY_HOPS?.trim().toLowerCase();
  const hops = !raw ? (process.env.NODE_ENV === 'production' ? 1 : 0) : raw === 'false' ? 0 : raw === 'true' ? 1 : Number(raw);
  if (!Number.isInteger(hops) || hops < 0 || hops > 10) {
    throw new Error(`TRUST_PROXY_HOPS must be an integer from 0 to 10 (got "${process.env.TRUST_PROXY_HOPS}")`);
  }
  return hops === 0 ? false : (_addr, hop) => hop < hops;
}

const app = Fastify({ logger: loggerOptions, trustProxy: trustProxyFromEnv() });

// Public endpoints carry no cookies, so a permissive origin is safe and lets browser-based
// clients (MCP Inspector) connect. Authorisation is the bearer token, not the origin.
await app.register(cors, {
  origin: true,
  allowedHeaders: ['authorization', 'content-type', 'mcp-protocol-version', 'mcp-session-id'],
  exposedHeaders: ['www-authenticate', 'mcp-session-id'],
});
await app.register(formbody);
await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });

app.get('/health', async () => ({ status: 'ok' }));

await app.register(oauthRoutes);

/**
 * Stateless: a fresh server + transport per request, so a restart or a second instance never
 * strands a session. JSON responses (no SSE) keep proxies and Render's router out of the way.
 */
async function serve(req: FastifyRequest, reply: FastifyReply, server: McpServer) {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  reply.hijack();
  reply.raw.on('close', () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  } catch (err) {
    req.log.error(err);
    if (!reply.raw.headersSent) {
      reply.raw.writeHead(500, { 'content-type': 'application/json' });
      reply.raw.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null }));
    }
  }
}

const unauthorized = (reply: FastifyReply, metadata: string) =>
  reply.code(401).header('www-authenticate', `Bearer resource_metadata="${metadata}"`).send({ error: 'unauthorized' });

app.post('/mcp', async (req, reply) => {
  const claims = readBearer(req, 'admin');
  if (!claims) return unauthorized(reply, RESOURCE_METADATA.admin);
  return serve(req, reply, buildServer(String(claims.sub)));
});

// Anonymous, so it is limited per caller IP twice: here per request, and per tool inside.
app.post('/shop/mcp', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
  return serve(req, reply, buildShopServer(null, `ip:${req.ip}`));
});

app.post('/account/mcp', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
  const claims = readBearer(req, 'account');
  if (!claims) return unauthorized(reply, RESOURCE_METADATA.account);
  const scopes = String(claims.scope ?? '').split(' ').filter(Boolean);
  return serve(req, reply, buildShopServer({ userId: String(claims.sub), scopes }, `user:${claims.sub}`));
});

// Stateless server: no standalone SSE stream and no session to delete.
const notAllowed = async (_req: unknown, reply: FastifyReply) =>
  reply.code(405).header('allow', 'POST').send({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
for (const path of ['/mcp', '/shop/mcp', '/account/mcp']) {
  app.get(path, notAllowed);
  app.delete(path, notAllowed);
}

app.listen({ port: env.port, host: '0.0.0.0' }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
