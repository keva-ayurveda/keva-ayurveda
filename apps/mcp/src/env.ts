import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Monorepo-root .env, regardless of cwd. Harmless when absent (Render injects real env vars).
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

function need(name: string, minLength = 1): string {
  const v = process.env[name]?.trim();
  if (!v || v.length < minLength) {
    throw new Error(`Missing or too short env var ${name}${minLength > 1 ? ` (min ${minLength} chars)` : ''}`);
  }
  return v;
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

/**
 * Redirect URIs an OAuth client may register. Claude's custom-connector callback plus loopback
 * (Claude Code, MCP Inspector). Anything else is refused at registration, so a stranger cannot
 * register a client that bounces authorization codes to their own site.
 */
const DEFAULT_REDIRECTS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
];

/**
 * Callbacks a shopper's assistant may register for the account connector: Claude and ChatGPT by
 * default, plus loopback. Add others (Gemini, Perplexity …) through MCP_ACCOUNT_ALLOWED_REDIRECTS
 * only after checking the exact callback URL in that assistant's own documentation.
 */
const DEFAULT_ACCOUNT_REDIRECTS = [
  ...DEFAULT_REDIRECTS,
  'https://chatgpt.com/connector_platform_oauth_redirect',
];

const list = (v: string | undefined, fallback: string[]) =>
  v ? v.split(',').map((s) => s.trim()).filter(Boolean) : fallback;

export const env = {
  port: Number(process.env.PORT ?? 4100),
  /** This service's own public origin, e.g. https://mcp.example.com (no trailing slash). */
  publicUrl: trimSlash(need('MCP_PUBLIC_URL')),
  /** The store API origin the tools call. */
  apiUrl: trimSlash(need('API_URL')),
  /** HMAC key shared with the API (its MCP_SERVICE_SECRET). Lets this service vouch for a staff member. */
  serviceSecret: need('MCP_SERVICE_SECRET', 32),
  /** HMAC key for the OAuth tokens this service issues. Rotating it signs everyone out. */
  signingSecret: need('MCP_SIGNING_SECRET', 32),
  supabaseUrl: trimSlash(need('SUPABASE_URL')),
  /** Publishable (anon) key — verifies an admin's password, and sends/checks a shopper's email code, at the consent screens. */
  supabaseAnonKey: need('SUPABASE_ANON_KEY'),
  allowedRedirects: list(process.env.MCP_ALLOWED_REDIRECTS, DEFAULT_REDIRECTS),
  accountAllowedRedirects: list(process.env.MCP_ACCOUNT_ALLOWED_REDIRECTS, DEFAULT_ACCOUNT_REDIRECTS),
  /** The storefront origin cart links and product URLs point at. */
  storefrontUrl: trimSlash(need('STOREFRONT_URL')),
  /** Store display name shown on sign-in pages and in the assistant's instructions. */
  brandName: process.env.BRAND_NAME?.trim() || 'Store',
  /** Optional one-paragraph description of the store appended to the shop assistant's instructions. */
  shopBlurb: process.env.SHOP_BLURB?.trim() || '',
  /** Public base for product images; defaults to the Supabase `product-media` bucket. */
  mediaBaseUrl: trimSlash(
    process.env.MEDIA_CDN_URL ?? `${trimSlash(need('SUPABASE_URL'))}/storage/v1/object/public/product-media`,
  ),
  /** Size advisor: `recommend_size` and the size chart in `get_product`. Apparel stores only; needs `sizes.ts` charts to match the catalogue. */
  featureSizeAdvisor: process.env.FEATURE_SIZE_ADVISOR === 'true',
  isProd: process.env.NODE_ENV === 'production',
};

export function isAllowedRedirect(uri: string, audience: 'admin' | 'account' = 'admin'): boolean {
  const allowed = audience === 'admin' ? env.allowedRedirects : env.accountAllowedRedirects;
  if (allowed.includes(uri)) return true;
  // Loopback clients choose a random port, so match on host rather than the exact URI.
  try {
    const u = new URL(uri);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

/** Host of a URL, e.g. "example.com" (falls back to the input). */
export const hostOfUrl = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};
export const storefrontHost = hostOfUrl(env.storefrontUrl);
export const publicHost = hostOfUrl(env.publicUrl);
/** Lowercase slug for server names, e.g. "my-store". */
export const brandSlug = env.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';
