import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { TREATMENTS_PATH, TREATMENTS_TITLE, treatmentHubs, treatmentPath, type TreatmentEntry } from "@/content/treatments";
import type { TreatmentHub } from "@/content/treatments/types";
import type { BlogSeoSite } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata, type SeoPage } from "@/lib/page-seo";

/*
 * Head tags and structured data for the treatment pages, through the shared WordPress/Yoast mirror in
 * page-seo.ts. The two listing pages keep exactly what the live site prints; a treatment's own page is
 * new, so its tags are built from its content. Server only (the banner lookup reads /public).
 */

export const treatmentHubPath = (hub: Pick<TreatmentHub, "slug">) => `/${hub.slug}`;

const hubSeo = (hub: TreatmentHub): SeoPage => ({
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

export const treatmentHubMetadata = (hub: TreatmentHub, site: BlogSeoSite): Metadata => pageMetadata(hubSeo(hub), site);

export const treatmentHubJsonLd = (hub: TreatmentHub, site: BlogSeoSite) => pageJsonLd(hubSeo(hub), site);

const HERO_DIR = "/treatments/hero";
const HERO_TYPES = ["webp", "jpg", "jpeg", "png"];

/**
 * The banner photo for a treatment and whether it is the treatment's own: the `heroImage` in its content,
 * else a file /public/treatments/hero/<id>.<webp|jpg|png>, else the photo of its listing page. Dropping a
 * file in that folder is all it takes to give a treatment its own banner.
 */
export function treatmentHero({ treatment, hub }: TreatmentEntry): { src: string; own: boolean } | null {
  if (treatment.heroImage) return { src: treatment.heroImage, own: true };
  for (const type of HERO_TYPES) {
    const file = `${HERO_DIR}/${treatment.id}.${type}`;
    if (existsSync(path.join(process.cwd(), "public", file))) return { src: file, own: true };
  }
  return hub.heroImage ? { src: hub.heroImage, own: false } : null;
}

/** The first paragraph without the bold marks, cut at a word to fit a search result. */
function summary(text: string, max = 158): string {
  const clean = text.replaceAll("**", "").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}…`;
}

const treatmentSeo = ({ treatment: t, hub }: TreatmentEntry, site: BlogSeoSite): SeoPage => {
  const description = t.paragraphs[0] ? summary(t.paragraphs[0]) : undefined;
  return {
    path: treatmentPath(t.id),
    title: t.name,
    seoTitle: `${t.title} - ${site.name}`,
    description,
    ogDescription: description,
    ogImage: t.image ? { url: t.image, width: 251, height: 251 } : undefined,
    publishedAt: hub.modifiedAt ?? hub.publishedAt,
    modifiedAt: hub.modifiedAt,
  };
};

export const treatmentMetadata = (entry: TreatmentEntry, site: BlogSeoSite): Metadata => pageMetadata(treatmentSeo(entry, site), site);

export const treatmentJsonLd = (entry: TreatmentEntry, site: BlogSeoSite) => pageJsonLd(treatmentSeo(entry, site), site);

/** The page that lists every treatment. New with this site, so its tags are written here. */
const indexSeo = (site: BlogSeoSite): SeoPage => {
  const description = "Every Ayurveda treatment and special treatment package at Keva Ayurveda, each with what it is, its benefits and who it is for.";
  const newest = treatmentHubs.map((hub) => hub.modifiedAt ?? hub.publishedAt).sort().at(-1) ?? "";
  return {
    path: TREATMENTS_PATH,
    title: TREATMENTS_TITLE,
    seoTitle: `${TREATMENTS_TITLE} - ${site.name}`,
    description,
    ogDescription: description,
    publishedAt: newest,
    modifiedAt: newest,
  };
};

export const treatmentIndexMetadata = (site: BlogSeoSite): Metadata => pageMetadata(indexSeo(site), site);

export const treatmentIndexJsonLd = (site: BlogSeoSite) => pageJsonLd(indexSeo(site), site);
