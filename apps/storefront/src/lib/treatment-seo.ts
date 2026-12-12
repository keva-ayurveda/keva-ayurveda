import type { Metadata } from "next";
import type { TreatmentHub } from "@/content/treatments/types";
import type { BlogSeoSite } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata, type SeoPage } from "@/lib/page-seo";

/*
 * Head tags and structured data for a treatment listing page: the shared WordPress/Yoast mirror in
 * page-seo.ts, fed from the hub's content file.
 */

export const treatmentHubPath = (hub: Pick<TreatmentHub, "slug">) => `/${hub.slug}`;

const seoPage = (hub: TreatmentHub): SeoPage => ({
  path: treatmentHubPath(hub),
  title: hub.title,
  seoTitle: hub.seoTitle,
  description: hub.description,
  ogDescription: hub.ogDescription,
  // The treatment illustrations are all 251×251.
  ogImage: hub.ogImage ? { url: hub.ogImage, width: 251, height: 251 } : undefined,
  publishedAt: hub.publishedAt,
  modifiedAt: hub.modifiedAt,
});

export const treatmentHubMetadata = (hub: TreatmentHub, site: BlogSeoSite): Metadata => pageMetadata(seoPage(hub), site);

export const treatmentHubJsonLd = (hub: TreatmentHub, site: BlogSeoSite) => pageJsonLd(seoPage(hub), site);
