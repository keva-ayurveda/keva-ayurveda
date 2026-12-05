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
 * A dedicated key, never a borrowed one. This used to fall back to SUPABASE_SERVICE_ROLE_KEY, which
 * tied two unrelated secrets together: rotating the database key silently broke every unsubscribe
 * link already in an inbox, and the most powerful credential the API holds was being used as an
 * HMAC key in a public, unauthenticated endpoint. Unset now means signing is off — welcome mail is
 * skipped (see emails/newsletter-welcome.ts) and unsubscribe links are refused — and
 * warnIfUnsubscribeUnconfigured() says so once at boot.
 */
function secret(): string | null {
  return process.env.NEWSLETTER_UNSUBSCRIBE_SECRET?.trim() || null;
}

/** True when unsubscribe links can be signed — and therefore when marketing mail may be sent. */
export function unsubscribeConfigured(): boolean {
  return !!secret();
}

/**
 * Boot-time warning, so a deploy without the secret is visible in the first lines of the log
 * rather than discovered when someone notices no welcome mail went out.
 */
export function warnIfUnsubscribeUnconfigured(log: { warn: (msg: string) => void }): void {
  if (unsubscribeConfigured()) return;
  log.warn(
    'NEWSLETTER_UNSUBSCRIBE_SECRET is not set: newsletter welcome mail is disabled and unsubscribe links will be rejected. Set it to a random value (openssl rand -hex 32).',
  );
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
