import { diseaseLinks } from "@/content/disease-links";
import { importedDiseases } from "@/content/disease-pages";
import { conditionCategories, doctors, reviewPlatforms, trustStats } from "@/content/home";
import type { Doctor } from "@/types";

/**
 * Disease pages, one entry per condition, built at `/diseases/<slug>`; indexable and listed in the sitemap.
 * All copy is the original site's (its Diseases and Additional Specialities pages) and lives in content/disease-pages.
 * Items written "Label: text" show the label in bold.
 * Add a disease by adding an entry there and a row in content/disease-links (the menu and the /diseases list read that).
 */
/** "disease" sections explain the condition; "treatment" sections cover Ayurvedic treatment and lifestyle. */
export type DiseaseSection = {
  heading: string;
  group: "disease" | "treatment";
  paragraphs?: string[];
  /** a table from the original page: column headings, then one array per row */
  table?: { head: string[]; rows: string[][] };
  items?: string[];
};

export type DiseasePage = {
  slug: string;
  /** shown in the kicker and the page title */
  condition: string;
  /** banner headline */
  headline: string;
  /** opening paragraph under the headline */
  intro: string;
  /** banner photo */
  image: string;
  imageAlt: string;
  /** which category's conditions are listed at the end */
  conditionCategory: string;
  /** doctors whose specialties or areas match are featured */
  doctorMatch: RegExp;
  sections: DiseaseSection[];
};

export const diseases: DiseasePage[] = importedDiseases;

export function getDisease(slug: string) {
  return diseases.find((c) => c.slug === slug);
}

/** Shared content a disease page shows: doctors with photos, reviews, the other diseases of its category, the clinic-wide numbers. */
export function diseaseData(c: DiseasePage) {
  const category = conditionCategories.find((x) => x.id === c.conditionCategory);
  /* every doctor with a photo, in panel order, the ones whose specialties name this condition first */
  const panel: Doctor[] = doctors.filter((d) => d.cutout);
  const treats = (d: Doctor) => c.doctorMatch.test([...(d.specialties ?? []), ...(d.areas ?? [])].join(" "));
  return {
    /** the other disease pages of the same category, A to Z */
    related: diseaseLinks.filter((l) => l.category === c.conditionCategory && l.slug !== c.slug),
    categoryLabel: category?.label ?? c.condition,
    doctors: [...panel.filter(treats), ...panel.filter((d) => !treats(d))],
    reviews: reviewPlatforms.flatMap((p) => p.reviews.map((r) => ({ ...r, platform: p.platform }))).slice(0, 3),
    stats: trustStats,
  };
}
