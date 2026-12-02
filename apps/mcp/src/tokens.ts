import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from './env';

/**
 * Compact signed tokens: base64url(json).base64url(hmac-sha256). Not JWTs on purpose — nothing
 * outside this service ever reads them, so there is no reason to carry a general-purpose format.
 *
 * Two bindings keep tokens in their lane:
 *  - `typ`: an authorization code can never be replayed as an access token (or a client id as a
 *    refresh token).
 *  - audience: the admin connector and the shopper account connector sign with different keys,
 *    both derived from MCP_SIGNING_SECRET, and carry `aud`. A shopper's token, client id or code
 *    is meaningless to the admin endpoint and vice versa, even though one service hosts both.
 */
export type TokenType = 'client' | 'txn' | 'code' | 'access' | 'refresh';
export type Audience = 'admin' | 'account';

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

const keys = new Map<Audience, Buffer>();
function keyFor(aud: Audience): Buffer {
  let k = keys.get(aud);
  if (!k) {
    k = createHmac('sha256', env.signingSecret).update(`caribouelk-mcp:${aud}`).digest();
    keys.set(aud, k);
  }
  return k;
}

function mac(aud: Audience, body: string): string {
  return createHmac('sha256', keyFor(aud)).update(body).digest('base64url');
}

export function sign(
  aud: Audience,
  typ: TokenType,
  claims: Record<string, unknown>,
  ttlSeconds?: number,
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    jti: randomUUID(),
    ...claims,
    typ,
    aud,
    iat: now,
    ...(ttlSeconds ? { exp: now + ttlSeconds } : {}),
  };
  const body = b64(JSON.stringify(payload));
  return `${body}.${mac(aud, body)}`;
}

export type Claims = Record<string, unknown> & { typ: TokenType; aud: Audience; jti: string; exp?: number };

export function verify(aud: Audience, token: unknown, typ: TokenType): Claims | null {
  if (typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(mac(aud, body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Claims;
    if (claims.typ !== typ || claims.aud !== aud) return null;
    if (claims.exp !== undefined && claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** PKCE S256: base64url(sha256(verifier)) must equal the challenge sent at /authorize. */
export function pkceMatches(verifier: unknown, challenge: unknown): boolean {
  if (typeof verifier !== 'string' || typeof challenge !== 'string') return false;
  if (verifier.length < 43 || verifier.length > 128) return false;
  const computed = createHash('sha256').update(verifier).digest('base64url');
  const a = Buffer.from(computed);
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Header value the API's requireStaff accepts: `<staffId>.<expiresAtMs>.<hmac>`, valid 60s. */
export function mcpAssertion(staffUserId: string): string {
  const exp = String(Date.now() + 60_000);
  const m = createHmac('sha256', env.serviceSecret).update(`${staffUserId}.${exp}`).digest('hex');
  return `${staffUserId}.${exp}.${m}`;
}

/**
 * Header value the API's getAuthUser accepts for a shopper: `<userId>.<scopes>.<expiresAtMs>.<hmac>`,
 * valid 60s. The `customer:` prefix inside the MAC keeps it distinct from a staff assertion.
 */
export function customerAssertion(userId: string, scopes: string[]): string {
  const exp = String(Date.now() + 60_000);
  const list = scopes.join(',');
  const m = createHmac('sha256', env.serviceSecret).update(`customer:${userId}:${list}:${exp}`).digest('hex');
  return `${userId}.${list}.${exp}.${m}`;
}
