import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { User } from '@supabase/supabase-js';
import { supabaseAdmin } from './supabase';
import { customerRouteAllowed, readCustomerAssertion } from './mcp';
import { can, cleanTabs, isPermission, type Permission } from './permissions';
import { auditActor, writeAudit } from './audit';

export interface StaffContext {
  userId: string;
  role: string;
  /** Admin tabs they may open; null = every tab (docs/staff-access.md). Owners ignore it. */
  tabs: string[] | null;
  /** From the verified Supabase user; null when the caller came through the MCP assertion. */
  email: string | null;
}

/**
 * STAFF_MFA_REQUIRED (default: required). Staff must have completed a TOTP challenge in this
 * session — Supabase marks that as `aal: 'aal2'` in the access token. Set to 'false' only for
 * local development or a store that has not rolled MFA out yet; any other value keeps it on.
 */
const STAFF_MFA_REQUIRED = process.env.STAFF_MFA_REQUIRED?.trim().toLowerCase() !== 'false';

/**
 * The `aal` claim of a Supabase access token. getUser() does not return it, so the payload is
 * read directly. Decoding without checking the signature is safe *only* because this runs after
 * supabaseAdmin.auth.getUser(token) has accepted the very same token — Supabase verified the
 * signature and expiry there, so the claims are the ones it issued.
 */
function tokenAal(token: string): string | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { aal?: unknown };
    return typeof claims.aal === 'string' ? claims.aal : null;
  } catch {
    return null;
  }
}

/**
 * The signed-in customer, with the identities Supabase has actually verified.
 * `email`/`phone` are null unless confirmed, because they're used to claim orders
 * that were placed before sign-in — an unverified address must never do that.
 */
export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
}

/**
 * Admin routes the MCP server (apps/mcp) may call on a staff member's behalf. Deny-by-default:
 * anything not listed here is refused when the caller authenticated with an MCP assertion, no
 * matter what role the staff member holds. Reads plus four low-risk writes. Money and fulfilment
 * (refund, cancel, carrier booking), staff management and settings are deliberately absent.
 *
 * A writer may carry a guard that inspects the body, so the MCP can be allowed a narrower slice of
 * a route than the admin app has (e.g. review status but not the public staff reply).
 */
type Guard = (req: FastifyRequest) => boolean;
const bodyOf = (req: FastifyRequest): Record<string, unknown> =>
  req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};

/** Customer-facing messages the MCP may re-send. Cancellation, refund and COD-confirm stay in the admin app. */
const RESENDABLE = new Set(['order_confirmed', 'order_shipped', 'out_for_delivery', 'order_delivered']);

const MCP_ALLOWED: ReadonlyMap<string, Guard | true> = new Map<string, Guard | true>([
  ['GET /v1/admin/me', true],
  ['GET /v1/admin/search', true],
  ['GET /v1/admin/orders', true],
  ['GET /v1/admin/orders/:id', true],
  ['GET /v1/admin/orders/:id/notifications', true],
  ['GET /v1/admin/returns', true],
  ['GET /v1/admin/returns/:id', true],
  ['GET /v1/admin/products', true],
  ['GET /v1/admin/products/:id', true],
  ['GET /v1/admin/collections', true],
  ['GET /v1/admin/collections/:id', true],
  ['GET /v1/admin/customers', true],
  ['GET /v1/admin/customers/:id', true],
  ['GET /v1/admin/discounts', true],
  ['GET /v1/admin/reviews', true],
  ['GET /v1/admin/reviews/counts', true],
  ['GET /v1/admin/notifications', true],
  // Low-risk writes — every one is audited before it runs (see auditMcpWrite).
  ['POST /v1/admin/orders/:id/tracking/sync', true],
  ['POST /v1/admin/orders/:id/notifications/resend', (r) => RESENDABLE.has(String(bodyOf(r).event))],
  ['POST /v1/admin/notifications/read', true],
  ['POST /v1/admin/notifications/read-all', true],
  [
    'PATCH /v1/admin/reviews/:id',
    (r) => {
      const keys = Object.keys(bodyOf(r));
      return keys.length === 1 && keys[0] === 'status';
    },
  ],
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Writes an audit_log row for an MCP-originated mutation *before* it runs, and the caller refuses
 * the request if this throws: a write that cannot be recorded does not happen.
 */
async function auditMcpWrite(req: FastifyRequest, staffId: string, route: string): Promise<void> {
  const params = (req.params ?? {}) as { id?: string };
  const entity = route.split(' ')[1]?.split('/')[3] ?? null; // /v1/admin/<entity>/…
  await db!.insert(schema.auditLog).values({
    staffId,
    action: `mcp:${route}`,
    entity,
    entityId: params.id && UUID_RE.test(params.id) ? params.id : null,
    data: { source: 'mcp', body: bodyOf(req) },
  });
}

/**
 * `x-mcp-assertion: <staffUserId>.<expiresAtMs>.<hmac>` — minted by the MCP server after it has
 * authenticated the staff member itself (OAuth, against Supabase). The HMAC key is
 * MCP_SERVICE_SECRET, shared only between the API and the MCP service. Returns the staff user id,
 * or null when the header is absent, malformed, expired or forged. Unset secret = feature off.
 */
function readMcpAssertion(req: FastifyRequest): string | null {
  const secret = process.env.MCP_SERVICE_SECRET;
  const raw = req.headers['x-mcp-assertion'];
  if (!secret || typeof raw !== 'string') return null;
  const [userId, exp, mac] = raw.split('.');
  if (!userId || !exp || !mac) return null;
  const expected = createHmac('sha256', secret).update(`${userId}.${exp}`).digest('hex');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (!Number.isFinite(Number(exp)) || Number(exp) < Date.now()) return null;
  return userId;
}

/**
 * Fastify preHandler — an active staff member, identified either by a Supabase JWT (the admin
 * app) or by an MCP assertion (the MCP server). The staff row is read from the database in both
 * cases, so deactivating someone cuts MCP access on their very next call.
 */
export async function requireStaff(req: FastifyRequest, reply: FastifyReply) {
  if (!db) return reply.code(503).send({ error: 'database not configured' });

  let userId: string | null = null;
  let email: string | null = null;
  const viaMcp = req.headers['x-mcp-assertion'] !== undefined;

  if (viaMcp) {
    userId = readMcpAssertion(req);
    if (!userId) return reply.code(401).send({ error: 'unauthorized' });
    const route = `${req.method} ${req.routeOptions?.url ?? ''}`;
    const rule = MCP_ALLOWED.get(route);
    if (!rule || (rule !== true && !rule(req))) return reply.code(403).send({ error: 'forbidden' });
  } else {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token || !supabaseAdmin) return reply.code(401).send({ error: 'unauthorized' });
    const user = await verifyStaffToken(token);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    // A stolen or phished password alone must not open the admin. The MCP path above is exempt:
    // it authenticates through its own OAuth flow, and its routes are a read-mostly allow-list.
    if (STAFF_MFA_REQUIRED && tokenAal(token) !== 'aal2') {
      return reply.code(403).send({ error: 'MFA_REQUIRED' });
    }
    userId = user.id;
    email = user.email;
  }

  const rows = await db
    .select()
    .from(schema.staffMembers)
    .where(and(eq(schema.staffMembers.userId, userId), eq(schema.staffMembers.isActive, true)))
    .limit(1);
  const member = rows[0];
  if (!member) return reply.code(403).send({ error: 'forbidden' });

  if (viaMcp && req.method !== 'GET') {
    try {
      await auditMcpWrite(req, member.userId, `${req.method} ${req.routeOptions?.url ?? ''}`);
    } catch (err) {
      req.log.error(err);
      return reply.code(503).send({ error: 'audit_unavailable' });
    }
  }

  (req as FastifyRequest & { staff?: StaffContext }).staff = {
    userId: member.userId,
    role: member.role,
    tabs: cleanTabs(member.tabs),
    email,
  };
}

/**
 * Check one permission for the signed-in staff member (after requireStaff). On refusal it sends
 * 403 and records the attempt as a 'denied' audit row — a pattern of denials is how a misused or
 * compromised low-privilege account shows up. Returns whether the caller may continue:
 *
 *   if (!(await requirePermission(req, reply, 'settings.payment'))) return reply;
 */
export async function requirePermission(
  req: FastifyRequest,
  reply: FastifyReply,
  permission: Permission,
): Promise<boolean> {
  const staff = (req as FastifyRequest & { staff?: StaffContext }).staff;
  if (staff && can(staff, permission)) return true;
  if (db) {
    try {
      const params = (req.params ?? {}) as Record<string, string | undefined>;
      await writeAudit(db, {
        ...auditActor(req),
        action: permission,
        entityType: req.routeOptions?.url?.split('/')[3] ?? null,
        entityId: params.id ?? params.userId ?? null,
        outcome: 'denied',
        changes: { method: req.method, route: req.routeOptions?.url ?? null },
      });
    } catch (err) {
      // The refusal stands either way; a missing denial row is worth a log line, not a 500.
      req.log.error({ err, permission }, 'audit write failed for denied permission');
    }
  }
  reply.code(403).send({ error: 'forbidden', permission });
  return false;
}

/**
 * preHandler for the admin plugin — enforces the route's declared `config.permission`. A route
 * with no (or an unknown) permission is refused here as a second line behind the startup check,
 * so a mistake fails closed rather than open.
 */
export async function requireRoutePermission(req: FastifyRequest, reply: FastifyReply) {
  const permission = req.routeOptions?.config?.permission;
  if (!isPermission(permission)) {
    req.log.error({ route: req.routeOptions?.url }, 'admin route has no declared permission');
    return reply.code(403).send({ error: 'forbidden' });
  }
  if (!(await requirePermission(req, reply, permission))) return reply;
}

/**
 * Verifying a Bearer token means a network call to Supabase Auth, and it sits on the critical
 * path of nearly every shopper request — checkout alone resolves the same token twice. The
 * result is memoised per token for a minute so a burst of clicks costs one verification.
 *
 * The trade: a token that is revoked mid-window keeps working until its entry ages out. That is
 * the same exposure as verifying the JWT locally against its signature (the approach Supabase
 * recommends for hot paths), which stays valid until the token itself expires — an hour, not a
 * minute. Shorten TTL_MS if that window ever needs to be tighter.
 */
const AUTH_TTL_MS = 60_000;
const AUTH_CACHE_MAX = 5_000;
const authCache = new Map<string, { at: number; value: AuthUser | null }>();

/**
 * Staff token verification, memoised per token for the same minute as shoppers' tokens below.
 * The admin fires several calls per screen (me, feature flags, the page's data, a notification
 * poll every 60 s), and each one was a round trip to Supabase Auth before any work began. Only
 * the verification is cached: the staff_members row is still read on every request, so
 * deactivating someone still cuts their access on their very next call. Same trade as below: a
 * signed-out token keeps verifying for up to a minute, well inside the token's own lifetime.
 */
const staffTokenCache = new Map<string, { at: number; value: { id: string; email: string | null } | null }>();

async function verifyStaffToken(token: string): Promise<{ id: string; email: string | null } | null> {
  if (!supabaseAdmin) return null;
  const hit = staffTokenCache.get(token);
  if (hit && Date.now() - hit.at < AUTH_TTL_MS) return hit.value;
  if (hit) staffTokenCache.delete(token);
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  const value = error || !data.user ? null : { id: data.user.id, email: data.user.email ?? null };
  if (staffTokenCache.size >= AUTH_CACHE_MAX) {
    const oldest = staffTokenCache.keys().next().value;
    if (oldest !== undefined) staffTokenCache.delete(oldest);
  }
  staffTokenCache.set(token, { at: Date.now(), value });
  return value;
}

function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email_confirmed_at ? user.email ?? null : null,
    phone: user.phone_confirmed_at ? user.phone ?? null : null,
    fullName: (user.user_metadata?.full_name as string | undefined) ?? null,
  };
}

async function resolveToken(token: string): Promise<AuthUser | null> {
  if (!supabaseAdmin) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return null;
  return toAuthUser(data.user);
}

/**
 * A shopper signed in through the account MCP connector. The MCP service has already verified
 * them (email code at its consent screen) and signs the header; the user record is still read
 * from Supabase so a deleted account stops working, and cached for a minute like a JWT is.
 */
const mcpUserCache = new Map<string, { at: number; value: AuthUser | null }>();

async function resolveMcpCustomer(req: FastifyRequest): Promise<AuthUser | null> {
  const who = readCustomerAssertion(req);
  if (!who || !supabaseAdmin) return null;
  if (!customerRouteAllowed(req, who)) return null;
  const hit = mcpUserCache.get(who.userId);
  if (hit && Date.now() - hit.at < AUTH_TTL_MS) return hit.value;
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(who.userId);
  const value = error || !data.user ? null : toAuthUser(data.user);
  if (mcpUserCache.size >= AUTH_CACHE_MAX) {
    const oldest = mcpUserCache.keys().next().value;
    if (oldest !== undefined) mcpUserCache.delete(oldest);
  }
  mcpUserCache.set(who.userId, { at: Date.now(), value });
  return value;
}

/** Resolve the signed-in customer from a Bearer token, or null if absent/invalid (no error thrown). */
export async function getAuthUser(req: FastifyRequest): Promise<AuthUser | null> {
  // An MCP customer header is the only identity considered when present — never mixed with a JWT,
  // and refused outright on any route outside CUSTOMER_MCP_ROUTES or the shopper's permissions.
  if (req.headers['x-mcp-customer'] !== undefined) return resolveMcpCustomer(req);
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token || !supabaseAdmin) return null;

  const hit = authCache.get(token);
  if (hit && Date.now() - hit.at < AUTH_TTL_MS) return hit.value;
  if (hit) authCache.delete(token);

  const value = await resolveToken(token);
  // Plain insertion-ordered eviction — the map is a latency cache, not a correctness store, so
  // dropping the oldest entry when it fills just costs one re-verification.
  if (authCache.size >= AUTH_CACHE_MAX) {
    const oldest = authCache.keys().next().value;
    if (oldest !== undefined) authCache.delete(oldest);
  }
  authCache.set(token, { at: Date.now(), value });
  return value;
}

/** Resolve the Supabase user id from a Bearer token, or null if absent/invalid (no error thrown). */
export async function getUserId(req: FastifyRequest): Promise<string | null> {
  return (await getAuthUser(req))?.id ?? null;
}

/** Fastify preHandler — requires any authenticated customer (Supabase JWT). Sets req.userId. */
export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const user = await getAuthUser(req);
  if (!user) return reply.code(401).send({ error: 'unauthorized' });
  // Same rule as staff writes: an assistant's change on a shopper's behalf is recorded first,
  // and does not happen if it cannot be recorded.
  if (req.headers['x-mcp-customer'] !== undefined && req.method !== 'GET') {
    try {
      const route = `${req.method} ${req.routeOptions?.url ?? ''}`;
      await db!.insert(schema.auditLog).values({
        staffId: null,
        action: `mcp-account:${route}`,
        entity: route.split(' ')[1]?.split('/')[3] ?? null,
        entityId: null,
        data: { source: 'mcp-account', customerId: user.id, params: req.params ?? {}, body: bodyOf(req) },
      });
    } catch (err) {
      req.log.error(err);
      return reply.code(503).send({ error: 'audit_unavailable' });
    }
  }
  const r = req as FastifyRequest & { userId?: string; authUser?: AuthUser };
  r.userId = user.id;
  r.authUser = user;
}
