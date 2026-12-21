/*
 * The two sitemaps that keep the WordPress move visible to search engines (SEO parity audit, 21 Dec 2026):
 *
 * - /sitemap_index.xml: the address Search Console and the old robots.txt know. It lists the new /sitemap.xml and,
 *   for the first weeks, /legacy-sitemap.xml.
 * - /legacy-sitemap.xml: every URL the WordPress sitemaps listed on 21 Dec 2026 (src/content/legacy-urls.json).
 *   They all redirect now; listing them makes Google re-crawl them sooner and see the new addresses (blog migration
 *   plan, "Keep the old URLs in a second sitemap for 4 weeks"). Remove it, and its line in the index, about 4 weeks
 *   after launch.
 *
 * Pure, so it can be unit-tested; the route handlers only add the HTTP response.
 */

const POST = /^\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/?$/;

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const strip = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/**
 * The old URLs worth listing. An old post is listed only once it has been imported (it has a redirect); one that
 * WordPress published after the import would answer 404 and only add errors to Search Console.
 */
export function legacyUrls(paths: readonly string[], importedPosts: ReadonlySet<string>): string[] {
  return paths.filter((p) => !POST.test(p) || importedPosts.has(strip(p)));
}

export function urlsetXml(origin: string, paths: readonly string[]): string {
  const base = origin.replace(/\/+$/, "");
  const urls = paths.map((p) => `<url><loc>${escapeXml(`${base}${p}`)}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function sitemapIndexXml(origin: string, sitemapPaths: readonly string[]): string {
  const base = origin.replace(/\/+$/, "");
  const items = sitemapPaths.map((p) => `<sitemap><loc>${escapeXml(`${base}${p}`)}</loc></sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>\n`;
}
