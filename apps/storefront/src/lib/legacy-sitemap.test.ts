import assert from "node:assert/strict";
import { test } from "node:test";
import legacyPaths from "../content/legacy-urls.json";
import redirects from "../content/redirects.json";
import { homeSeo, specialitySeo, specialitySeoSlugs } from "../content/legacy-page-seo";
import { essentials } from "../content/home";
import { footerNav, mainNav } from "../content/site";
import { specialityPages } from "../content/specialityPages";
import { legacyUrls, sitemapIndexXml, urlsetXml } from "./legacy-sitemap";
import { pageJsonLd } from "./page-seo";
import { isGone, resolveRedirect } from "./redirects";

// Run: node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts   (from the repo root)

test("the legacy sitemap keeps old pages and imported posts, and drops posts that were never imported", () => {
  const paths = ["/", "/about-us/", "/2026/12/06/imported-post/", "/2026/12/18/not-imported/", "/category/x/"];
  assert.deepEqual(legacyUrls(paths, new Set(["/2026/12/06/imported-post"])), [
    "/",
    "/about-us/",
    "/2026/12/06/imported-post/",
    "/category/x/",
  ]);
});

test("the committed snapshot lists every old URL once, and most posts have a redirect", () => {
  const paths = legacyPaths as string[];
  assert.equal(new Set(paths).size, paths.length);
  const imported = new Set((redirects as { from: string }[]).map((r) => r.from));
  const kept = legacyUrls(paths, imported);
  assert.ok(kept.length > 450 && kept.length <= paths.length, `${kept.length} of ${paths.length}`);
});

test("sitemap XML is well formed and escapes URLs", () => {
  const xml = urlsetXml("https://example.com/", ["/a/", "/b?x=1&y=2"]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.ok(xml.includes("<loc>https://example.com/a/</loc>"));
  assert.ok(xml.includes("<loc>https://example.com/b?x=1&amp;y=2</loc>"));
  const index = sitemapIndexXml("https://example.com", ["/sitemap.xml", "/legacy-sitemap.xml"]);
  assert.equal((index.match(/<sitemap><loc>/g) ?? []).length, 2);
  assert.ok(index.includes("<sitemapindex"));
});

test("every speciality page has its live title and dates, and only real slugs do", () => {
  assert.deepEqual([...specialitySeoSlugs].sort(), specialityPages.map((p) => p.slug).sort());
  for (const slug of specialitySeoSlugs) {
    const seo = specialitySeo(slug, "x");
    assert.ok(seo?.seoTitle.endsWith(" - Keva Ayurveda"), slug);
    assert.equal(seo?.path, `/${slug}`);
  }
  assert.equal(specialitySeo("not-a-page", "x"), null);
});

test("the home page breadcrumb is a single Home item, as on the live site", () => {
  const graph = pageJsonLd(homeSeo, { url: "https://example.com", name: "Keva Ayurveda", logo: "/logo.png" } as never)[
    "@graph"
  ] as { "@type": string; itemListElement?: unknown[] }[];
  const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList");
  assert.equal(crumbs?.itemListElement?.length, 1);
});

test("no menu, footer or home-page link goes through a redirect", () => {
  const hrefs = [
    ...mainNav.flatMap((g) => [g.href, ...(g.groups ?? []).flatMap((s) => [...s.items.map((l) => l.href), ...(s.more ? [s.more.href] : [])])]),
    ...footerNav.flatMap((c) => c.links.map((l) => l.href)),
    ...essentials.map((e) => e.href),
  ].filter((h) => h.startsWith("/"));
  for (const href of hrefs) {
    assert.equal(isGone(href), false, href);
    const r = resolveRedirect(href);
    assert.ok(!r || r.status !== 301, `${href} redirects to ${r?.to}`);
  }
});
