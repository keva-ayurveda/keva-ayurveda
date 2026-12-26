import { getTagTarget } from "@/lib/blog";

/*
 * Old WordPress tag archives (/tag/<slug>/, and their /page/<n>/ and /feed/ URLs). The new site has no
 * tag pages (05 SEO plan, "URL mapping"): each known tag answers 301 with the category most of its
 * posts share, worked out by the API from the database, so it stays right as posts are re-tagged. A tag
 * that never existed is 410 Gone, which search engines drop faster than a 404.
 *
 * src/proxy.ts lets /tag/ paths through untouched, trailing slash included, so this is one hop.
 */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function GET(request: Request, { params }: RouteContext<"/tag/[...path]">) {
  const [first] = (await params).path;
  const slug = first ? decodeURIComponent(first).toLowerCase() : "";

  let target: string | null = null;
  try {
    target = SLUG.test(slug) ? await getTagTarget(slug) : null;
  } catch (err) {
    // API unreachable: a temporary error, so crawlers come back instead of dropping the URL.
    console.error("[blog] tag lookup failed", err);
    return new Response("Temporarily unavailable", { status: 503, headers: { "Retry-After": "300" } });
  }

  // Only a path on this site: an absolute or `//host` target would send the visitor elsewhere.
  if (!target || !/^\/(?![/\\])/.test(target)) {
    return new Response("Gone", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const url = new URL(target, request.url);
  // Campaign tags and the like on the old URL are kept, as src/proxy.ts does for every other redirect.
  url.search = new URL(request.url).search;
  return Response.redirect(url, 301);
}
