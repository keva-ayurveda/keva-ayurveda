import type { Metadata } from "next";
import type { BlogSeoSite } from "@/lib/blog-seo";

/*
 * Head tags and structured data for a page moved from WordPress, mirroring what Yoast emits today
 * (title, canonical, Open Graph, and the WebPage / ImageObject / BreadcrumbList / WebSite /
 * Organization graph) so the move does not change what Google reads. Pure functions; the page passes
 * the site details in. No SearchAction: the new site has no search.
 */

export interface SeoPage {
  /** Root-relative path without a trailing slash, e.g. "/medical-insurance". */
  path: string;
  /** Page name, used as the last breadcrumb item. */
  title: string;
  /** A page that sits between Home and this one in the breadcrumb. */
  parent?: { name: string; path: string };
  /** The <title> exactly as on the live site. */
  seoTitle: string;
  /** Meta description; leave out when the live page has none. */
  description?: string;
  ogDescription?: string;
  /** Absolute or root-relative image with its pixel size. */
  ogImage?: { url: string; width: number; height: number };
  publishedAt: string;
  modifiedAt?: string;
}

const origin = (site: BlogSeoSite) => site.url.replace(/\/+$/, "");
const absolute = (site: BlogSeoSite, path: string) => (/^https?:\/\//.test(path) ? path : `${origin(site)}${path}`);

export function pageMetadata(page: SeoPage, site: BlogSeoSite): Metadata {
  const url = absolute(site, page.path);
  return {
    // `absolute` stops the root layout's "%s | Site" template from changing the imported title.
    title: { absolute: page.seoTitle },
    // null (not undefined) so the root layout's site-wide description is not inherited.
    description: page.description ?? null,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      locale: (site.language ?? "en-US").replace("-", "_"),
      title: page.seoTitle,
      ...(page.ogDescription ? { description: page.ogDescription } : {}),
      url,
      siteName: site.name,
      ...(page.modifiedAt ? { modifiedTime: page.modifiedAt } : {}),
      ...(page.ogImage ? { images: [{ ...page.ogImage, url: absolute(site, page.ogImage.url) }] } : {}),
    },
    twitter: { card: "summary_large_image" },
  };
}

export function pageJsonLd(page: SeoPage, site: BlogSeoSite) {
  const home = `${origin(site)}/`;
  const url = absolute(site, page.path);
  const language = site.language ?? "en-US";
  const id = {
    image: `${url}#primaryimage`,
    breadcrumb: `${url}#breadcrumb`,
    website: `${home}#website`,
    organization: `${home}#organization`,
    logo: `${home}#/schema/logo/image/`,
  };
  const image = page.ogImage ? absolute(site, page.ogImage.url) : null;
  const logoUrl = site.logo ? absolute(site, site.logo.url) : null;

  const webPage = {
    "@type": "WebPage",
    "@id": url,
    url,
    name: page.seoTitle,
    isPartOf: { "@id": id.website },
    ...(image ? { primaryImageOfPage: { "@id": id.image }, image: { "@id": id.image }, thumbnailUrl: image } : {}),
    datePublished: page.publishedAt,
    ...(page.modifiedAt ? { dateModified: page.modifiedAt } : {}),
    ...(page.description ? { description: page.description } : {}),
    breadcrumb: { "@id": id.breadcrumb },
    inLanguage: language,
    potentialAction: [{ "@type": "ReadAction", target: [url] }],
  };

  const imageObject =
    image && page.ogImage
      ? [{ "@type": "ImageObject", inLanguage: language, "@id": id.image, url: image, contentUrl: image, width: page.ogImage.width, height: page.ogImage.height }]
      : [];

  // Home › (parent ›) page, as on WordPress: the last item carries no link. The home page itself is a one-item trail.
  const trail =
    page.path === "/"
      ? [{ name: "Home" }]
      : [
          { name: "Home", item: home },
          ...(page.parent ? [{ name: page.parent.name, item: absolute(site, page.parent.path) }] : []),
          { name: page.title },
        ];
  const breadcrumb = {
    "@type": "BreadcrumbList",
    "@id": id.breadcrumb,
    itemListElement: trail.map((entry, i) => ({ "@type": "ListItem", position: i + 1, ...entry })),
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

  return { "@context": "https://schema.org", "@graph": [webPage, ...imageObject, breadcrumb, website, organization] };
}
