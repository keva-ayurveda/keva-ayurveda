/** Query parameters that say how a visit arrived or which list was open. Every other one is dropped. */
const KEPT_PARAMS = /^(utm_[a-z]+|gclid|gbraid|wbraid|fbclid|msclkid|page|sort|collection)$/;

/**
 * A URL without the query parameters analytics has no use for: a sign-in code, an order number, a
 * search on a health catalogue. The fragment goes too. Anything that isn't a URL comes back unchanged.
 */
export function scrubUrl(raw: string): string {
  const cut = raw.search(/[?#]/);
  if (cut === -1) return raw;
  const query = raw[cut] === '?' ? raw.slice(cut + 1).split('#')[0]! : '';
  const kept = new URLSearchParams([...new URLSearchParams(query)].filter(([k]) => KEPT_PARAMS.test(k))).toString();
  return raw.slice(0, cut) + (kept ? `?${kept}` : '');
}
