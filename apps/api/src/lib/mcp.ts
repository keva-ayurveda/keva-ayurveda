import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

/**
 * Trust between the API and the MCP service (apps/mcp). Both sides hold MCP_SERVICE_SECRET; an
 * unset secret turns every MCP path off.
 *
 * Three headers, each with one job:
 *  - `x-mcp-service-key`   the secret itself. Proves a request came from the MCP service. Gates the
 *                          internal grant routes and exempts the service from the per-IP rate limit
 *                          (every shopper's assistant reaches the API from the MCP server's one IP;
 *                          the MCP service enforces its own per-shopper and per-IP limits).
 *  - `x-mcp-assertion`     the MCP service vouching for a staff member (see auth.ts requireStaff).
 *  - `x-mcp-customer`      the MCP service vouching for a shopper who signed in through the account
 *                          connector, carrying the permissions that shopper approved.
 */

function secret(): string | null {
  return process.env.MCP_SERVICE_SECRET || null;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** True when the request carries the MCP service key. */
export function hasServiceKey(req: FastifyRequest): boolean {
  const key = secret();
  const raw = req.headers['x-mcp-service-key'];
  return !!key && typeof raw === 'string' && safeEqual(raw, key);
}

/**
 * Customer routes an account-connector assistant may call, and the permission each one needs.
 * Deny-by-default: checkout, carts, addresses, returns and reviews are absent, so a shopper's
 * assistant can never place an order, change an address or start a return.
 */
export const CUSTOMER_MCP_ROUTES: ReadonlyMap<string, string> = new Map([
  ['GET /v1/orders', 'orders:read'],
  ['GET /v1/orders/:id', 'orders:read'],
  ['GET /v1/account/wishlist', 'wishlist:write'],
  ['POST /v1/account/wishlist', 'wishlist:write'],
  ['DELETE /v1/account/wishlist/:productId', 'wishlist:write'],
]);

export interface McpCustomer {
  userId: string;
  scopes: string[];
}

/**
 * `x-mcp-customer: <userId>.<scope,scope>.<expiresAtMs>.<hmac>`. The MAC covers a `customer:`
 * prefix, so a staff assertion (a different message) can never be replayed as a customer one.
 * Returns null when absent, malformed, forged or expired.
 */
export function readCustomerAssertion(req: FastifyRequest): McpCustomer | null {
  const key = secret();
  const raw = req.headers['x-mcp-customer'];
  if (!key || typeof raw !== 'string') return null;
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  const [userId, scopes, exp, mac] = parts as [string, string, string, string];
  const expected = createHmac('sha256', key).update(`customer:${userId}:${scopes}:${exp}`).digest('hex');
  if (!safeEqual(mac, expected)) return null;
  if (!Number.isFinite(Number(exp)) || Number(exp) < Date.now()) return null;
  return { userId, scopes: scopes ? scopes.split(',') : [] };
}

/** Does this signed-in shopper's grant cover the route being called? */
export function customerRouteAllowed(req: FastifyRequest, who: McpCustomer): boolean {
  const need = CUSTOMER_MCP_ROUTES.get(`${req.method} ${req.routeOptions?.url ?? ''}`);
  return !!need && who.scopes.includes(need);
}
