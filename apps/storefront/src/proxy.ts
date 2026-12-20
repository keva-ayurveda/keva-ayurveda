import { NextResponse, type NextRequest } from "next/server";
import { blogPageCount } from "@/lib/blog-page-count";
import { isBadBlogPage, isGone, resolveRedirect } from "@/lib/redirects";

/*
 * Next 16's request hook (formerly middleware). It only sends old URLs to their new address:
 * WordPress post URLs from src/content/redirects.json, the old list/category/tag/author/feed URLs,
 * paths that end in `/`, and blog list pages past the last one. Each takes exactly one hop, which is why next.config.ts sets
 * `skipTrailingSlashRedirect` (Next would otherwise strip the slash first: two hops).
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Old URLs removed on purpose: 410 at once, with or without the trailing slash (no redirect first).
  if (isGone(pathname)) {
    return new NextResponse("Gone", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const hit = resolveRedirect(pathname);
  if (hit) {
    // A plain URL, not `nextUrl.clone()`: NextURL remembers the request's trailing slash and would put it back.
    const url = new URL(request.url);
    const [path, query] = hit.to.split("?");
    // Assigning the path (not building a URL from it) keeps the redirect on this host whatever the path holds.
    url.pathname = path || "/";
    // The visitor's query string is kept (campaign tags and the like); a target's own query goes first.
    if (query) url.search = [query, url.search.replace(/^\?/, "")].filter(Boolean).join("&");
    return NextResponse.redirect(url, hit.status);
  }

  // /shop is now the curated landing; filtered or sorted links (old bookmarks, ads) belong to the full list.
  if (pathname === "/shop" && (searchParams.has("collection") || searchParams.has("sort"))) {
    const url = new URL(request.url);
    url.pathname = "/shop/all";
    return NextResponse.redirect(url, 308);
  }

  if (isBadBlogPage(pathname, searchParams.get("page"))) {
    const url = new URL(request.url);
    url.searchParams.delete("page");
    return NextResponse.redirect(url, 308);
  }

  // `/blog?page=99`: a page past the last one goes back to /blog. Temporary (307), because the
  // number of pages grows as posts are published.
  const page = pathname === "/blog" ? searchParams.get("page") : null;
  if (page && Number(page) > 1) {
    const pageCount = await blogPageCount();
    if (pageCount !== null && Number(page) > Math.max(pageCount, 1)) {
      const url = new URL(request.url);
      url.searchParams.delete("page");
      return NextResponse.redirect(url, 307);
    }
  }

  return NextResponse.next();
}

export const config = {
  // Pages only: skip Next's own files, API routes, the PostHog proxy (/ingest, whose paths end in `/` and
  // must not be redirected) and anything with a file extension (public assets, icons).
  matcher: ["/((?!_next/|api/|ingest/|.*\\.[\\w]+$).*)"],
};
