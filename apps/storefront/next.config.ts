import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/*
 * Security headers (Keva platform plan, 04 §8).
 *
 * No nonces: the site uses Cache Components / Partial Prerendering, and nonce-based CSP forces
 * every page to render dynamically (node_modules/next/dist/docs/01-app/02-guides/
 * content-security-policy.md, "Static vs Dynamic Rendering with CSP"). So inline scripts need
 * 'unsafe-inline', and the protection comes from the host allowlists.
 *
 * Rollout per 04 §7 T-11: the directives that cannot break the site are enforced now. The full
 * policy ships as Report-Only; enforce it (move FULL_CSP into Content-Security-Policy) after a
 * week with no violations in the browser console on staging.
 */
const isDev = process.env.NODE_ENV === "development";
const origin = (url?: string) => {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
};
const API = origin(process.env.NEXT_PUBLIC_API_URL);
const API_BASE = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ?? "";
const SUPABASE = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
const SUPABASE_WS = SUPABASE.replace(/^https:/, "wss:");
const MEDIA = origin(process.env.NEXT_PUBLIC_MEDIA_URL);

const ENFORCED_CSP = [
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

const FULL_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  // Sentry's Session Replay (checkout only) compresses recordings in a blob worker.
  "worker-src 'self' blob:",
  `img-src 'self' blob: data: https://i.ytimg.com ${SUPABASE} ${MEDIA}`.replace(/\s+/g, " ").trim(),
  "font-src 'self'",
  `connect-src 'self' ${API} ${SUPABASE} ${SUPABASE_WS} https://lumberjack.razorpay.com`.replace(/\s+/g, " ").trim(),
  // www.google.com: the live Google map on each branch page (/locations/<slug>).
  "frame-src https://www.youtube-nocookie.com https://www.google.com https://api.razorpay.com https://checkout.razorpay.com",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

/*
 * Shop product images (next/image). Only the public `product-media` bucket on this project's
 * Supabase host, plus the optional media CDN (NEXT_PUBLIC_MEDIA_URL, limited to its own path
 * prefix). With no store env (production today) neither exists and nothing is added.
 */
type RemotePattern = { protocol: "https" | "http"; hostname: string; port?: string; pathname: string; search?: string };
const remotePattern = (base: string | undefined, path: string): RemotePattern | null => {
  try {
    if (!base) return null;
    const url = new URL(base);
    const protocol = url.protocol.replace(":", "");
    if (protocol !== "https" && protocol !== "http") return null;
    return { protocol, hostname: url.hostname, port: url.port, pathname: path, search: "" };
  } catch {
    return null;
  }
};
const mediaPrefix = (base?: string) => {
  try {
    return base ? `${new URL(base).pathname.replace(/\/+$/, "")}/**` : "";
  } catch {
    return "";
  }
};
const productImagePatterns = [
  remotePattern(process.env.NEXT_PUBLIC_SUPABASE_URL, "/storage/v1/object/public/product-media/**"),
  remotePattern(process.env.NEXT_PUBLIC_MEDIA_URL, mediaPrefix(process.env.NEXT_PUBLIC_MEDIA_URL)),
].filter((p): p is RemotePattern => !!p);

/*
 * PostHog ingestion through this origin (the loader sets `api_host: "/ingest"`): requests to a
 * posthog.com host are on every tracker blocklist, same-origin ones are not. Normalised like the
 * kit's posthogIngestHost(), because a malformed rewrite destination fails the build. The SDK's
 * own scripts come from the region's assets host.
 */
const POSTHOG_INGEST = (() => {
  const raw = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "").trim().replace(/\/+$/, "");
  const url = raw ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : "https://us.i.posthog.com";
  try {
    new URL(url);
    return url;
  } catch {
    return "https://us.i.posthog.com";
  }
})();
const POSTHOG_ASSETS = POSTHOG_INGEST.replace("://us.i.", "://us-assets.i.").replace("://eu.i.", "://eu-assets.i.");

const securityHeaders = [
  { key: "Content-Security-Policy", value: ENFORCED_CSP },
  { key: "Content-Security-Policy-Report-Only", value: FULL_CSP },
  // 1 week first (04 §8); raise to max-age=63072000; includeSubDomains; preload once confirmed.
  { key: "Strict-Transport-Security", value: "max-age=604800; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // payment=(self) lets Razorpay's checkout use the Payment Request API from our pages.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Off for two reasons: trailing slashes are handled in src/proxy.ts, so an old WordPress URL
  // (`/2026/10/03/post/`) reaches its new address in one redirect instead of two; and PostHog's API
  // (/ingest) is trailing-slash sensitive, so a redirect there would break ingestion.
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Hero and page-banner photos: browsers keep them for a week. next/image reads this header from the source file
      // and gives the optimised copy (/_next/image) the same max-age, since it is longer than minimumCacheTTL (4 h).
      // Files here are cached by name, so a replacement photo needs a new file name to show before the week is up.
      { source: "/hero/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
    ];
  },
  async redirects() {
    return [
      // The old Yoast sitemaps go to the index that replaces them (src/app/sitemap_index.xml). src/proxy.ts skips
      // paths with a file extension, so these are handled here.
      { source: "/:name(post|page|category|post_tag|author)-sitemap.xml", destination: "/sitemap_index.xml", statusCode: 301 },
    ];
  },
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: `${POSTHOG_ASSETS}/static/:path*` },
      { source: "/ingest/array/:path*", destination: `${POSTHOG_ASSETS}/array/:path*` },
      { source: "/ingest/:path*", destination: `${POSTHOG_INGEST}/:path*` },
      // dev only: a phone on the Wi-Fi IP or an ngrok tunnel reaches the local API through this server (see src/lib/store.ts)
      ...(isDev && API_BASE ? [{ source: "/__dev-api/:path*", destination: `${API_BASE}/:path*` }] : []),
    ];
  },
  // Engine packages ship raw TypeScript.
  transpilePackages: ["@store/storefront-kit", "@store/analytics", "@store/core"],
  // dev only: lets a phone or another Mac load the dev server over the Wi-Fi IP, a Bonjour *.local name or an ngrok tunnel (Next 16 blocks other hosts by default)
  allowedDevOrigins: ["192.168.1.2", "192.168.1.25", "*.local", "*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app"],
  // hide the Next.js dev tools badge (the round N in the corner) during local runs
  devIndicators: false,
  cacheComponents: true,
  experimental: {
    // Off for builds: Vercel restores this cache between deploys, and it served an old globals.css (26 Dec 2026: the
    // phone type scale was in the commit but not in the live CSS). A clean compile costs seconds.
    turbopackFileSystemCacheForBuild: false,
  },
  partialPrefetching: true,
  images: {
    // YouTube thumbnails for the video testimonials, then shop product images (see above)
    remotePatterns: [{ protocol: "https", hostname: "i.ytimg.com", pathname: "/vi/**" }, ...productImagePatterns],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/*
 * Sentry build step (@sentry/nextjs): wires src/instrumentation*.ts and the sentry.*.config.ts files into
 * the build and, when SENTRY_AUTH_TOKEN is set (Vercel), uploads source maps so production stack traces
 * read as TypeScript. Without the token the build passes and only the upload is skipped. Org and project
 * come from SENTRY_ORG / SENTRY_PROJECT.
 */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  // More files in the upload, so every frame maps back to source.
  widenClientFileUpload: true,
  // Maps are uploaded, never served.
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
