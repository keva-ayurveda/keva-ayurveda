import type { Metadata } from "next";
import type { TreatmentHub } from "@/content/treatments/types";
import type { BlogSeoSite } from "@/lib/blog-seo";

/*
 * Head tags and structured data for a treatment listing page, mirroring what WordPress/Yoast emits
 * today (title, canonical, Open Graph, and the WebPage / ImageObject / BreadcrumbList / WebSite /
 * Organization graph) so the move does not change what Google reads. Pure functions; the page passes
 * the site details in. No SearchAction: the new site has no search.
 */

const origin = (site: BlogSeoSite) => site.url.replace(/\/+$/, "");
const absolute = (site: BlogSeoSite, path: string) => (/^https?:\/\//.test(path) ? path : `${origin(site)}${path}`);

export const treatmentHubPath = (hub: Pick<TreatmentHub, "slug">) => `/${hub.slug}`;

export function treatmentHubMetadata(hub: TreatmentHub, site: BlogSeoSite): Metadata {
  const url = absolute(site, treatmentHubPath(hub));
  return {
    // `absolute` stops the root layout's "%s | Site" template from changing the imported title.
    title: { absolute: hub.seoTitle },
    // null (not undefined) so the root layout's site-wide description is not inherited.
    description: hub.description ?? null,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      locale: (site.language ?? "en-US").replace("-", "_"),
      title: hub.seoTitle,
      ...(hub.ogDescription ? { description: hub.ogDescription } : {}),
      url,
      siteName: site.name,
      ...(hub.modifiedAt ? { modifiedTime: hub.modifiedAt } : {}),
      ...(hub.ogImage ? { images: [{ url: absolute(site, hub.ogImage), width: 251, height: 251 }] } : {}),
    },
    twitter: { card: "summary_large_image" },
  };
}

export function treatmentHubJsonLd(hub: TreatmentHub, site: BlogSeoSite) {
  const home = `${origin(site)}/`;
  const url = absolute(site, treatmentHubPath(hub));
  const language = site.language ?? "en-US";
  const id = {
    image: `${url}#primaryimage`,
    breadcrumb: `${url}#breadcrumb`,
    website: `${home}#website`,
    organization: `${home}#organization`,
    logo: `${home}#/schema/logo/image/`,
  };
  const image = hub.ogImage ? absolute(site, hub.ogImage) : null;
  const logoUrl = site.logo ? absolute(site, site.logo.url) : null;

  const webPage = {
    "@type": "WebPage",
    "@id": url,
    url,
    name: hub.seoTitle,
    isPartOf: { "@id": id.website },
    ...(image ? { primaryImageOfPage: { "@id": id.image }, image: { "@id": id.image }, thumbnailUrl: image } : {}),
    datePublished: hub.publishedAt,
    ...(hub.modifiedAt ? { dateModified: hub.modifiedAt } : {}),
    ...(hub.description ? { description: hub.description } : {}),
    breadcrumb: { "@id": id.breadcrumb },
    inLanguage: language,
    potentialAction: [{ "@type": "ReadAction", target: [url] }],
  };

  const imageObject = image
    ? [{ "@type": "ImageObject", inLanguage: language, "@id": id.image, url: image, contentUrl: image, width: 251, height: 251 }]
    : [];

  // Home › page, as on WordPress: the last item carries no link.
  const breadcrumb = {
    "@type": "BreadcrumbList",
    "@id": id.breadcrumb,
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: home },
      { "@type": "ListItem", position: 2, name: hub.title },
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
