import legacyPaths from "@/content/legacy-urls.json";
import redirects from "@/content/redirects.json";
import { site } from "@/content/site";
import { legacyUrls, urlsetXml } from "@/lib/legacy-sitemap";

/* /legacy-sitemap.xml: the old WordPress URLs, for about 4 weeks after launch. See src/lib/legacy-sitemap.ts. */
export function GET() {
  const imported = new Set((redirects as { from: string }[]).map((r) => r.from));
  const body = urlsetXml(site.url, legacyUrls(legacyPaths as string[], imported));
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
