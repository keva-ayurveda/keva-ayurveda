import { site } from "@/content/site";
import { sitemapIndexXml } from "@/lib/legacy-sitemap";

/*
 * /sitemap_index.xml: the sitemap address Search Console and the WordPress robots.txt know. Remove the legacy entry
 * about 4 weeks after launch (src/lib/legacy-sitemap.ts).
 */
export function GET() {
  const body = sitemapIndexXml(site.url, ["/sitemap.xml", "/legacy-sitemap.xml"]);
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
