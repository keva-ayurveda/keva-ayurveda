/**
 * Unsubscribe links for newsletter mail.
 *
 * The link has to work from an inbox, with no session and no click-through to a login — so the
 * token itself is the authorisation. It is an HMAC over the address rather than a stored column:
 * no migration, nothing to keep in sync, and it stays valid forever, which matters because people
 * unsubscribe from mail that has been sitting in their inbox for a year.
 *
 * Signing (not just base64) is the point. A bare address in the URL would let anyone unsubscribe
 * anyone else by editing the query string, and would turn the endpoint into a way to quietly
 * suppress a competitor's customers.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Any stable server-only secret is a valid HMAC key. Falling back to the service-role key keeps
 * welcome mail working on a deploy that never set the dedicated variable; the key itself is not
 * recoverable from the digest.
 */
function secret(): string | null {
  return (
    process.env.NEWSLETTER_UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || null
  );
}

/** True when unsubscribe links can be signed — and therefore when marketing mail may be sent. */
export function unsubscribeConfigured(): boolean {
  return !!secret();
}

function digest(email: string, key: string): string {
  return createHmac('sha256', key).update(email).digest('base64url');
}

/** `<base64url(email)>.<hmac>` — self-contained, so nothing needs storing. */
export function signUnsubscribeToken(email: string): string | null {
  const key = secret();
  if (!key) return null;
  return `${Buffer.from(email).toString('base64url')}.${digest(email, key)}`;
}

/** The address the token vouches for, or null if it was forged, edited or truncated. */
export function verifyUnsubscribeToken(token: string): string | null {
  const key = secret();
  if (!key) return null;

  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const email = Buffer.from(token.slice(0, dot), 'base64url').toString('utf8');
  if (!email) return null;

  const provided = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(digest(email, key));
  // Length-check first: timingSafeEqual throws on a mismatch rather than returning false.
  if (provided.length !== expected.length) return null;
  return timingSafeEqual(provided, expected) ? email : null;
}

/** Absolute unsubscribe URL for an email body. */
export function unsubscribeUrl(email: string): string | null {
  const token = signUnsubscribeToken(email);
  if (!token) return null;
  const base = (process.env.API_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  return `${base}/v1/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
}
