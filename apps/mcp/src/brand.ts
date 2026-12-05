import { existsSync, readFileSync } from 'node:fs';
import { env } from './env';

/**
 * Visual pieces for the sign-in pages. Everything is inlined because those pages run under
 * `default-src 'none'` (only `img-src data:` is opened for the logo): no fonts, files or scripts.
 */

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// The store's mark, shown beside the connecting assistant. Drop `assets/brand-logo.(svg|webp|png)`
// (about 128px) into this service per client; the first one found is inlined as a data: URI.
const LOGO_TYPES: [string, string][] = [
  ['svg', 'image/svg+xml'],
  ['webp', 'image/webp'],
  ['png', 'image/png'],
];
const LOGO_DATA_URI = (() => {
  for (const [ext, mime] of LOGO_TYPES) {
    const url = new URL(`../assets/brand-logo.${ext}`, import.meta.url);
    if (existsSync(url)) return `data:${mime};base64,${readFileSync(url).toString('base64')}`;
  }
  return '';
})();

/**
 * Claude's official symbol (Anthropic; via Wikimedia Commons "Claude_AI_symbol.svg"), reduced to its single path.
 * Shown only to identify Claude as the app being connected, the usual use of a client logo on a consent screen.
 */
const CLAUDE_SYMBOL = readFileSync(new URL('../assets/claude-symbol.svg', import.meta.url), 'utf8')
  .trim()
  .replace('<svg ', '<svg width="48" height="48" aria-hidden="true" ');

interface ClientLook {
  name: string;
  mark: string;
}

/** Recognise the connecting app by its (already allowlisted) callback host, not its self-chosen name. */
function clientLook(clientName: string, redirectUri: unknown): ClientLook {
  let host = '';
  try {
    host = new URL(String(redirectUri)).hostname;
  } catch {
    /* fall through to the monogram */
  }
  if (host === 'claude.ai' || host === 'claude.com' || host.endsWith('.claude.ai') || host.endsWith('.claude.com')) {
    return { name: 'Claude', mark: `<span class="mark mark-client mark-claude">${CLAUDE_SYMBOL}</span>` };
  }
  const initial = esc((clientName.trim()[0] ?? '?').toUpperCase());
  return { name: clientName, mark: `<span class="mark mark-client mark-mono" aria-hidden="true">${initial}</span>` };
}

/** The two logos joined by a secure link, used at the top of every sign-in step. */
export function connectHeader(clientName: string, redirectUri: unknown): { pair: string; client: string } {
  const look = clientLook(clientName, redirectUri);
  const pair = `<div class="pair" role="img" aria-label="${esc(look.name)} connecting to ${esc(env.brandName)}">
<span class="mark mark-brand">${LOGO_DATA_URI ? `<img src="${LOGO_DATA_URI}" width="56" height="56" alt="">` : `<span class="mark-mono" aria-hidden="true">${esc((env.brandName[0] ?? 'S').toUpperCase())}</span>`}</span>
<span class="link" aria-hidden="true"><span class="dash"></span><span class="knot"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg></span><span class="dash"></span></span>
${look.mark}
</div>`;
  return { pair, client: esc(look.name) };
}

export const LOCK_ICON =
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

export const CHECK_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
