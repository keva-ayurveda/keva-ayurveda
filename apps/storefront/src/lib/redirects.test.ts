import assert from "node:assert/strict";
import { test } from "node:test";
import entries from "../content/redirects.json";
import { createRedirectResolver, isBadBlogPage, isGone, legacyPageRedirects, normalisePath, resolveRedirect } from "./redirects";

// Run: node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts   (from the repo root)

const list = entries as unknown as { from: string; to: string }[];

test("normalisePath decodes, collapses slashes and strips the trailing slash", () => {
  assert.equal(normalisePath("/"), "/");
  assert.equal(normalisePath("/about-us/"), "/about-us");
  assert.equal(normalisePath("/a//b///"), "/a/b");
  assert.equal(normalisePath("/caf%C3%A9/"), "/café");
  assert.equal(normalisePath("/100%/"), "/100%");
});

const fixture = createRedirectResolver([
  { from: "/2026/11/09/constipation-or-ibs-a-guide", to: "/blog/constipation-or-ibs-a-guide" },
  // A renamed post: the old slug goes straight to the current one.
  { from: "/2025/12/17/why-ayurveda-recommends-eating-curd-only-winter", to: "/blog/why-ayurveda-recommends-eating-curd-only-in-winter" },
]);

test("a post matches with and without the slash, in one 301", () => {
  const to = { to: "/blog/constipation-or-ibs-a-guide", status: 301 };
  assert.deepEqual(fixture("/2026/11/09/constipation-or-ibs-a-guide/"), to);
  assert.deepEqual(fixture("/2026/11/09/constipation-or-ibs-a-guide"), to);
  assert.deepEqual(fixture("/2026/11/09/Constipation-or-IBS-a-guide/"), to);
});

test("a renamed post goes straight to its current URL", () => {
  assert.deepEqual(fixture("/2025/12/17/why-ayurveda-recommends-eating-curd-only-winter/"), {
    to: "/blog/why-ayurveda-recommends-eating-curd-only-in-winter",
    status: 301,
  });
});

test("an unknown old post is not redirected (it stays a 404)", () => {
  assert.equal(fixture("/2019/01/01/unknown-post"), null);
});

test("every entry in the redirect file resolves to its own target", () => {
  for (const { from, to } of list) {
    assert.deepEqual(resolveRedirect(`${from}/`), { to, status: 301 }, from);
    assert.match(to, /^\/blog\/[^/]+$/, `target of ${from}`);
    assert.equal(resolveRedirect(to), null, `${to} must not redirect again`);
  }
});

test("the Additional Specialities page keeps its address; the old footer's misspelling goes to it", () => {
  assert.equal(resolveRedirect("/additional-specialities"), null);
  assert.deepEqual(resolveRedirect("/additional-specialities/"), { to: "/additional-specialities", status: 308 });
  assert.deepEqual(resolveRedirect("/additional-specialties"), { to: "/additional-specialities", status: 301 });
  assert.equal(resolveRedirect("/diseases"), null);
});

test("old list pages go to /blog", () => {
  for (const p of ["/blogs", "/blogs/", "/blogs/3", "/blogs/3/", "/blogs/page/2", "/blogs/page/2/"]) {
    assert.deepEqual(resolveRedirect(p), { to: "/blog", status: 301 }, p);
  }
});

test("the feed and the bare /category and /tag paths go to /blog", () => {
  for (const p of ["/feed/", "/feed", "/category/", "/tag"]) {
    assert.deepEqual(resolveRedirect(p), { to: "/blog", status: 301 }, p);
  }
});

test("category archives keep their path; paged and feed URLs land on the matching page in one hop", () => {
  assert.equal(resolveRedirect("/category/general-health"), null);
  assert.deepEqual(resolveRedirect("/category/general-health/"), { to: "/category/general-health", status: 308 });
  assert.deepEqual(resolveRedirect("/category/general-health/page/3/"), { to: "/category/general-health?page=3", status: 301 });
  assert.deepEqual(resolveRedirect("/category/general-health/page/1/"), { to: "/category/general-health", status: 301 });
  assert.deepEqual(resolveRedirect("/category/general-health/feed/"), { to: "/category/general-health", status: 301 });
});

test("author archives go to the about page", () => {
  for (const p of ["/author/kevateam/", "/author/admin", "/author", "/author/kevateam/page/2/"]) {
    assert.deepEqual(resolveRedirect(p), { to: "/about-us", status: 301 }, p);
  }
});

test("tag URLs are left to the tag route, trailing slash included, so they take one hop", () => {
  for (const p of ["/tag/agni-digestion-tips/", "/tag/a", "/tag/liver/page/2/", "/tag/liver/feed/"]) {
    assert.equal(resolveRedirect(p), null, p);
  }
});

test("look-alike paths are left alone", () => {
  for (const p of ["/", "/blog", "/blog/some-post", "/blogs/abc", "/tags", "/categoryx", "/feedback", "/about-us", "/2019/01/01/unknown-post"]) {
    assert.equal(resolveRedirect(p), null, p);
  }
});

test("a trailing slash alone is a 308 to the same path", () => {
  assert.deepEqual(resolveRedirect("/about-us/"), { to: "/about-us", status: 308 });
  assert.deepEqual(resolveRedirect("/blog/"), { to: "/blog", status: 308 });
  assert.deepEqual(resolveRedirect("/blog/some-post/"), { to: "/blog/some-post", status: 308 });
  assert.deepEqual(resolveRedirect("/2019/01/01/unknown-post/"), { to: "/2019/01/01/unknown-post", status: 308 });
});

test("a doubled slash never becomes a redirect to another host", () => {
  assert.deepEqual(resolveRedirect("//evil.example/"), { to: "/evil.example", status: 308 });
  assert.deepEqual(resolveRedirect("/%2F%2Fevil.example/"), { to: "/evil.example", status: 308 });
});

test("bad ?page values on /blog are caught", () => {
  assert.equal(isBadBlogPage("/blog", null), false);
  assert.equal(isBadBlogPage("/blog", "2"), false);
  assert.equal(isBadBlogPage("/blog", "1"), true);
  assert.equal(isBadBlogPage("/blog", "0"), true);
  assert.equal(isBadBlogPage("/blog", "abc"), true);
  assert.equal(isBadBlogPage("/blog", "2.5"), true);
  assert.equal(isBadBlogPage("/blog", "-3"), true);
  assert.equal(isBadBlogPage("/shop", "abc"), false);
});

/*
 * The 18 WordPress pages the new site has no page for (SEO parity audit, 21 Dec 2026). Each one is in the live
 * sitemap, so each must answer in one hop: a 301 to its closest page, or 410 for the plugin leftover.
 */
const LEGACY_PAGES: Record<string, string> = {
  "/ayurveda-facials-details": "/ayurveda-facials",
  "/ayurveda-recipes": "/category/ayurveda-recipes",
  "/ayurveda-treatment-centre-india": "/holistic-care",
  "/ayurveda-treatments": "/treatment",
  "/best-ayurveda-doctor-in-bangalore": "/doctors",
  "/case-studies": "/testimonials",
  "/home-2": "/",
  "/home-remedies": "/category/general-health",
  "/landing": "/book-consultation",
  "/medical-tourism": "/holistic-care",
  "/naturopathy": "/holistic-care",
  "/online-consultation": "/book-consultation",
  "/rejuvenative-treatments": "/rejuvenative-treatments-details",
  "/thank-you": "/",
  "/video-testimonials": "/testimonials",
  "/wellness-tourism": "/keva-ayurveda-balkatmane-ayurveda-retreat-udupi",
};

test("every old WordPress page without a new page gets one 301 to its closest page", () => {
  for (const [from, to] of Object.entries(LEGACY_PAGES)) {
    assert.deepEqual(resolveRedirect(`${from}/`), { to, status: 301 }, from);
    assert.deepEqual(resolveRedirect(from), { to, status: 301 }, from);
  }
});

test("a page rebuilt at its old address is no longer redirected", () => {
  assert.equal(resolveRedirect("/covid-19"), null);
  assert.equal(resolveRedirect("/best-franchisee-in-india"), null);
  assert.equal(resolveRedirect("/home-care-services"), null);
  assert.equal(resolveRedirect("/franchise-application"), null);
  for (const path of ["/swarnabindu", "/ayurveda-facials", "/body-analysis"]) {
    assert.equal(resolveRedirect(path), null, path);
  }
});

test("a speciality's old healing stories page goes to the one page", () => {
  assert.deepEqual(resolveRedirect("/testimonials/skin-care/"), { to: "/testimonials", status: 301 });
  assert.equal(resolveRedirect("/testimonials"), null);
});

test("the old medicines page goes to the shop only while the shop is open", () => {
  assert.deepEqual(createRedirectResolver(legacyPageRedirects(true))("/ayurveda-medicines/"), { to: "/shop", status: 301 });
  assert.deepEqual(createRedirectResolver(legacyPageRedirects(false))("/ayurveda-medicines/"), { to: "/treatment", status: 301 });
});

test("the slider plugin's preview page is gone", () => {
  assert.equal(isGone("/slide-anything-popup-preview/"), true);
  assert.equal(isGone("/slide-anything-popup-preview"), true);
  assert.equal(isGone("/weight-management"), false);
});
