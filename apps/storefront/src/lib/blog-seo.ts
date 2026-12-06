import type { Metadata } from "next";
import type { BlogPostDetail, BlogTerm } from "@store/storefront-kit";

/*
 * Head tags and structured data for a blog post, mirroring what WordPress/Yoast emits today so the
 * move does not change what Google reads (docs/plans/2026-12-05-blog-migration.md, "Launch safeguards → 1").
 *
 * Pure functions: no env, no imports from the app. The page passes the site details in.
 * Unit tests: blog-seo.test.ts.
 *
 * Differences from Yoast, on purpose:
 *  - URLs are the new ones (`/blog/<slug>`), and the canonical with them.
 *  - No CommentAction/commentCount (no comments here), no SearchAction (no site search), and the
 *    author has no `url` (author pages are gone).
 *  - `wordCount` is counted from the body here; Yoast's own count can differ by a few words.
 *  - The cover image has no width/height: the API does not return them.
 */

export interface BlogSeoSite {
  /** "Keva Ayurveda" */
  name: string;
  /** Origin, e.g. https://www.example.com (a trailing slash is ignored). */
  url: string;
  /** WebSite description. */
  description: string;
  /** Post author shown in the schema only. */
  author: string;
  /** Absolute or root-relative logo URL with its pixel size. */
  logo?: { url: string; width: number; height: number } | null;
  /** Yoast uses en-US. */
  language?: string;
}

const UNCATEGORIZED = "uncategorized";

export const blogPostPath = (slug: string) => `/blog/${slug}`;

const origin = (site: BlogSeoSite) => site.url.replace(/\/+$/, "");
const absolute = (site: BlogSeoSite, path: string) => (/^https?:\/\//.test(path) ? path : `${origin(site)}${path}`);

/** The exact Yoast title when one was imported; otherwise Yoast's own pattern, "Title - Site". */
export function blogPostTitle(post: { title: string; seoTitle: string | null }, siteName: string): string {
  return post.seoTitle?.trim() || `${post.title} - ${siteName}`;
}

/** Category names for `articleSection`: in order, without WordPress's "Uncategorized". */
export function articleSections(categories: BlogTerm[]): string[] {
  return categories
    .filter((c) => c.slug.toLowerCase() !== UNCATEGORIZED && c.name.trim().toLowerCase() !== UNCATEGORIZED)
    .map((c) => c.name);
}

/** Words in the visible text of an HTML body. */
export function wordCount(html: string): number {
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .trim();
  return text ? text.split(/\s+/).length : 0;
}

/** Whole minutes, never 0. Falls back to 200 words a minute when the API has no figure. */
export function readingMinutes(post: { readingMinutes: number | null; body: string }): number {
  return post.readingMinutes && post.readingMinutes > 0
    ? Math.round(post.readingMinutes)
    : Math.max(1, Math.round(wordCount(post.body) / 200));
}

/** The `@graph` Yoast builds for a post: Article, WebPage, ImageObject, BreadcrumbList, WebSite, Organization, Person. */
export function blogPostJsonLd(detail: BlogPostDetail, site: BlogSeoSite) {
  const { post, categories, tags } = detail;
  const home = `${origin(site)}/`;
  const url = absolute(site, blogPostPath(post.slug));
  const language = site.language ?? "en-US";
  const id = {
    article: `${url}#article`,
    image: `${url}#primaryimage`,
    breadcrumb: `${url}#breadcrumb`,
    website: `${home}#website`,
    organization: `${home}#organization`,
    logo: `${home}#/schema/logo/image/`,
    person: `${home}#/schema/person/${site.author.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  };
  const cover = post.coverImage ? absolute(site, post.coverImage) : null;
  const keywords = tags.map((t) => t.name);
  const sections = articleSections(categories);
  const words = wordCount(post.body);
  const title = blogPostTitle(post, site.name);

  const article = {
    "@type": "Article",
    "@id": id.article,
    isPartOf: { "@id": url },
    author: { name: site.author, "@id": id.person },
    headline: post.title,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    mainEntityOfPage: { "@id": url },
    ...(words ? { wordCount: words } : {}),
    publisher: { "@id": id.organization },
    ...(cover ? { image: { "@id": id.image }, thumbnailUrl: cover } : {}),
    // Yoast leaves these out entirely when a post has no tags, or only the "Uncategorized" category.
    ...(keywords.length ? { keywords } : {}),
    ...(sections.length ? { articleSection: sections } : {}),
    inLanguage: language,
  };

  const webPage = {
    "@type": "WebPage",
    "@id": url,
    url,
    name: title,
    isPartOf: { "@id": id.website },
    ...(cover ? { primaryImageOfPage: { "@id": id.image }, image: { "@id": id.image }, thumbnailUrl: cover } : {}),
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    ...(post.seoDescription ? { description: post.seoDescription } : {}),
    breadcrumb: { "@id": id.breadcrumb },
    inLanguage: language,
    potentialAction: [{ "@type": "ReadAction", target: [url] }],
  };

  const image = cover
    ? [
        {
          "@type": "ImageObject",
          inLanguage: language,
          "@id": id.image,
          url: cover,
          contentUrl: cover,
          ...(post.coverAlt ? { caption: post.coverAlt } : {}),
        },
      ]
    : [];

  // Home › post, as on WordPress: the last item carries no link.
  const breadcrumb = {
    "@type": "BreadcrumbList",
    "@id": id.breadcrumb,
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: home },
      { "@type": "ListItem", position: 2, name: post.title },
    ],
  };

  const website = {
    "@type": "WebSite",
    "@id": id.website,
    url: home,
    name: site.name,
    description: site.description,
    publisher: { "@id": id.organization },
    inLanguage: language,
  };

  const logoUrl = site.logo ? absolute(site, site.logo.url) : null;
  const organization = {
    "@type": "Organization",
    "@id": id.organization,
    name: site.name,
    url: home,
    ...(site.logo && logoUrl
      ? {
          logo: {
            "@type": "ImageObject",
            inLanguage: language,
            "@id": id.logo,
            url: logoUrl,
            contentUrl: logoUrl,
            width: site.logo.width,
            height: site.logo.height,
            caption: site.name,
          },
          image: { "@id": id.logo },
        }
      : {}),
  };

  const person = { "@type": "Person", "@id": id.person, name: site.author };

  return {
    "@context": "https://schema.org",
    "@graph": [article, webPage, ...image, breadcrumb, website, organization, person],
  };
}

/** Serialise for a <script type="application/ld+json">, escaping `<` so post text cannot close the tag. */
export const serializeJsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** <title>, description, canonical, Open Graph and Twitter tags for a post. */
export function blogPostMetadata(detail: BlogPostDetail, site: BlogSeoSite): Metadata {
  const { post } = detail;
  const title = blogPostTitle(post, site.name);
  const url = absolute(site, blogPostPath(post.slug));
  // Yoast prints a meta description only when one was written; Open Graph falls back to the excerpt.
  const description = post.seoDescription?.trim() || undefined;
  const social = description ?? post.excerpt?.trim() ?? undefined;
  const cover = post.coverImage ? absolute(site, post.coverImage) : null;
  const minutes = readingMinutes(post);

  return {
    // `absolute` stops the root layout's "%s | Site" template from adding to the imported title.
    title: { absolute: title },
    // null (not undefined) so the root layout's site-wide description is not inherited.
    description: description ?? null,
    alternates: { canonical: url },
    authors: [{ name: site.author }],
    openGraph: {
      type: "article",
      locale: (site.language ?? "en-US").replace("-", "_"),
      title,
      ...(social ? { description: social } : {}),
      url,
      siteName: site.name,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      ...(cover ? { images: [{ url: cover, ...(post.coverAlt ? { alt: post.coverAlt } : {}) }] } : {}),
    },
    twitter: {
      card: cover ? "summary_large_image" : "summary",
      title,
      ...(social ? { description: social } : {}),
      ...(cover ? { images: [cover] } : {}),
    },
    other: {
      "twitter:label1": "Written by",
      "twitter:data1": site.author,
      "twitter:label2": "Est. reading time",
      "twitter:data2": `${minutes} minute${minutes === 1 ? "" : "s"}`,
    },
  };
}
