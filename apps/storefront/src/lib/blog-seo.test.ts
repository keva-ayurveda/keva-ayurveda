import assert from "node:assert/strict";
import { test } from "node:test";
import type { BlogPostDetail } from "@store/storefront-kit";
import { articleSections, blogPostJsonLd, blogPostMetadata, blogPostTitle, serializeJsonLd, wordCount, type BlogSeoSite } from "./blog-seo";

// Run: apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts   (from the repo root)

const site: BlogSeoSite = {
  name: "Keva Ayurveda",
  url: "https://www.example.com/",
  description: "Best Ayurveda Clinic in Bangalore",
  author: "KevaTeam",
  logo: { url: "/brand/logo.png", width: 371, height: 72 },
};

const detail = (over: Partial<BlogPostDetail["post"]> = {}, rest: Partial<Omit<BlogPostDetail, "post">> = {}): BlogPostDetail => ({
  post: {
    slug: "wrong-food-combinations",
    title: "These Ayurvedic Wrong Food Combinations Could Harm Your Digestion",
    excerpt: "Good digestion is the cornerstone of health.",
    coverImage: "https://media.example.com/blog/cover.jpeg",
    coverAlt: "Food on a table",
    publishedAt: "2025-12-23T10:37:41+00:00",
    readingMinutes: 4,
    primaryCategory: { slug: "ayurveda-recipes", name: "Ayurveda Recipes" },
    body: "<h2>Why it matters</h2><p>Good digestion is the <strong>cornerstone</strong> of health.</p>",
    seoTitle: "These Ayurvedic Wrong Food Combinations Could Harm Your Digestion - Keva Ayurveda",
    seoDescription: null,
    updatedAt: "2026-02-17T10:03:01+00:00",
    ...over,
  },
  categories: [
    { slug: "ayurveda-recipes", name: "Ayurveda Recipes" },
    { slug: "best-ayurveda-clinic", name: "Best Ayurveda Clinic" },
    { slug: "general-health", name: "General Health" },
  ],
  tags: [
    { slug: "agni-digestion-tips", name: "Agni digestion tips" },
    { slug: "ayurvedic-food-combinations", name: "Ayurvedic food combinations" },
    { slug: "kapha-pitta-vata-balance", name: "Kapha-Pitta-Vata balance" },
  ],
  related: [],
  ...rest,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const node = (graph: { "@graph": any[] }, type: string) => graph["@graph"].find((n) => n["@type"] === type);

test("title is the imported Yoast title, untouched; otherwise 'Title - Site'", () => {
  assert.equal(blogPostTitle({ title: "A", seoTitle: "Exact | Title" }, "Keva Ayurveda"), "Exact | Title");
  assert.equal(blogPostTitle({ title: "A", seoTitle: null }, "Keva Ayurveda"), "A - Keva Ayurveda");
  assert.equal(blogPostTitle({ title: "A", seoTitle: "  " }, "Keva Ayurveda"), "A - Keva Ayurveda");
});

test("the graph has the same node types as Yoast", () => {
  const types = blogPostJsonLd(detail(), site)["@graph"].map((n) => n["@type"]);
  assert.deepEqual(types, ["Article", "WebPage", "ImageObject", "BreadcrumbList", "WebSite", "Organization", "Person"]);
});

test("Article carries headline, dates, author, publisher, keywords and sections in order", () => {
  const graph = blogPostJsonLd(detail(), site);
  const article = node(graph, "Article");
  const url = "https://www.example.com/blog/wrong-food-combinations";
  assert.equal(article.headline, "These Ayurvedic Wrong Food Combinations Could Harm Your Digestion");
  assert.equal(article.datePublished, "2025-12-23T10:37:41+00:00");
  assert.equal(article.dateModified, "2026-02-17T10:03:01+00:00");
  assert.deepEqual(article.mainEntityOfPage, { "@id": url });
  assert.equal(article.author.name, "KevaTeam");
  assert.equal(article.author["@id"], node(graph, "Person")["@id"]);
  assert.equal(article.publisher["@id"], node(graph, "Organization")["@id"]);
  assert.equal(article.image["@id"], node(graph, "ImageObject")["@id"]);
  assert.deepEqual(article.keywords, ["Agni digestion tips", "Ayurvedic food combinations", "Kapha-Pitta-Vata balance"]);
  assert.deepEqual(article.articleSection, ["Ayurveda Recipes", "Best Ayurveda Clinic", "General Health"]);
  assert.equal(article.wordCount, 10);
  assert.equal(node(graph, "Person").name, "KevaTeam");
  assert.equal(node(graph, "WebPage").url, url);
  assert.equal(node(graph, "Organization").logo.url, "https://www.example.com/brand/logo.png");
});

test("no tags → no keywords; only Uncategorized → no articleSection", () => {
  const article = node(
    blogPostJsonLd(detail({}, { tags: [], categories: [{ slug: "uncategorized", name: "Uncategorized" }] }), site),
    "Article",
  );
  assert.equal("keywords" in article, false);
  assert.equal("articleSection" in article, false);
});

test("Uncategorized is dropped from a mixed list", () => {
  assert.deepEqual(
    articleSections([
      { slug: "uncategorized", name: "Uncategorized" },
      { slug: "general-health", name: "General Health" },
    ]),
    ["General Health"],
  );
});

test("breadcrumb is Home › post title, the last item without a link", () => {
  const items = node(blogPostJsonLd(detail(), site), "BreadcrumbList").itemListElement;
  assert.deepEqual(items, [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://www.example.com/" },
    { "@type": "ListItem", position: 2, name: "These Ayurvedic Wrong Food Combinations Could Harm Your Digestion" },
  ]);
});

test("a post without a cover has no image nodes", () => {
  const graph = blogPostJsonLd(detail({ coverImage: null }), site);
  assert.equal(node(graph, "ImageObject"), undefined);
  assert.equal("image" in node(graph, "Article"), false);
});

test("metadata: absolute title, canonical, article Open Graph; description only when set", () => {
  const meta = blogPostMetadata(detail(), site);
  assert.deepEqual(meta.title, { absolute: "These Ayurvedic Wrong Food Combinations Could Harm Your Digestion - Keva Ayurveda" });
  assert.equal(meta.description, null);
  assert.deepEqual(meta.alternates, { canonical: "https://www.example.com/blog/wrong-food-combinations" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const og = meta.openGraph as any;
  assert.equal(og.type, "article");
  assert.equal(og.publishedTime, "2025-12-23T10:37:41+00:00");
  assert.equal(og.description, "Good digestion is the cornerstone of health.");
  assert.equal(og.images[0].url, "https://media.example.com/blog/cover.jpeg");

  const withDescription = blogPostMetadata(detail({ seoDescription: "Written for search." }), site);
  assert.equal(withDescription.description, "Written for search.");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  assert.equal((withDescription.openGraph as any).description, "Written for search.");
});

test("wordCount ignores tags and entities; serializeJsonLd escapes <", () => {
  assert.equal(wordCount("<p>One two&nbsp;three</p><ul><li>four</li></ul>"), 4);
  assert.equal(wordCount(""), 0);
  assert.equal(serializeJsonLd({ a: "</script>" }).includes("<"), false);
});
