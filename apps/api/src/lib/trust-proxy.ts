/**
 * How many reverse proxies sit in front of the API, and therefore which X-Forwarded-For entry is
 * the real client.
 *
 * Without this, `request.ip` is the address of Render's load balancer, so every shopper shares one
 * rate-limit bucket: one busy minute and checkout 429s for everybody, while an abuser is never
 * singled out. Trusting *all* forwarded hops (`trustProxy: true`) is the opposite mistake — the
 * left-most X-Forwarded-For entry is whatever the client typed, so the limits could be dodged by
 * sending a new fake address per request.
 *
 * TRUST_PROXY_HOPS counts proxies from the server outwards. Render terminates TLS in one load
 * balancer that appends the caller's address, so 1 is correct there (the production default).
 * Locally there is no proxy: default off, so a forged header cannot change `request.ip`.
 *
 * Hop trust is a function rather than Fastify's numeric option: Fastify 5.12+ treats a number as
 * "trust nothing" (it cannot verify the immediate peer). On Render the immediate peer is always the
 * platform's balancer — the service is not reachable any other way — so counting hops is sound.
 */
export type TrustProxy = false | ((addr: string, hop: number) => boolean);

export function trustProxyFromEnv(env: NodeJS.ProcessEnv = process.env): TrustProxy {
  const raw = env.TRUST_PROXY_HOPS?.trim().toLowerCase();
  let hops: number;
  if (!raw) hops = env.NODE_ENV === 'production' ? 1 : 0;
  else if (raw === 'false') hops = 0;
  else if (raw === 'true') hops = 1;
  else hops = Number(raw);
  if (!Number.isInteger(hops) || hops < 0 || hops > 10) {
    throw new Error(`TRUST_PROXY_HOPS must be an integer from 0 to 10 (got "${env.TRUST_PROXY_HOPS}")`);
  }
  if (hops === 0) return false;
  return (_addr, hop) => hop < hops;
}
