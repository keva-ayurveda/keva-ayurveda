import type { SeoPage } from "@/lib/page-seo";
import { site } from "@/content/site";

/*
 * Head tags for pages that kept their WordPress address but were rebuilt by hand: the <title>, breadcrumb name
 * and dates exactly as Yoast published them on 21 Dec 2026 (SEO parity audit), so the move does not change what
 * Google reads. Descriptions are the new site's own (the live pages had none, except the home page; see below).
 * No Open Graph images: the live ones are WordPress uploads that go away at launch.
 */

/*
 * The home page. The title is the live one, kept for the launch (SEO plan 05: parity first, improvements after
 * rankings settle). The live meta description is not carried over: it calls Dr. Krishna Kumar the "No.1 Ayurveda
 * Doctor" and claims 25000+ patients, unverifiable claims a health site should not repeat. The site-wide
 * description is used instead.
 */
export const homeSeo: SeoPage = {
  path: "/",
  title: "Home",
  seoTitle: "Best Ayurveda Clinic | Famous Ayurveda Doctor in Bangalore",
  description: site.description,
  ogDescription: site.description,
  publishedAt: "2022-07-01T08:37:00+00:00",
  modifiedAt: "2026-10-13T11:58:53+00:00",
};

export const aboutSeo: SeoPage = {
  path: "/about-us",
  title: "About us",
  seoTitle: "About us - Keva Ayurveda",
  description: "India's first NABH-accredited Ayurveda company. Our journey, awards and recognition.",
  publishedAt: "2022-01-08T08:37:12+00:00",
  modifiedAt: "2026-11-18T12:16:22+00:00",
};

/* The page is headed "Healing Stories" now; the title keeps the word the live page ranked with. */
export const testimonialsSeo: SeoPage = {
  path: "/testimonials",
  title: "Testimonials",
  seoTitle: "Testimonials - Keva Ayurveda",
  description:
    "Patient testimonials for Keva Ayurveda by speciality: weight management, spine and joint care, skin, hair, Panchakarma and more.",
  publishedAt: "2022-05-19T16:43:07+00:00",
  modifiedAt: "2022-06-14T06:47:53+00:00",
};

type LiveSpeciality = { title: string; seoTitle: string; publishedAt: string; modifiedAt: string };

/** The 12 speciality pages (/<slug>), keyed by slug. `title` is the live breadcrumb name. */
const specialities: Record<string, LiveSpeciality> = {
  "weight-management": { title: "Weight Management", seoTitle: "Weight Management - Keva Ayurveda", publishedAt: "2022-03-07T02:25:58+00:00", modifiedAt: "2025-06-17T10:50:15+00:00" },
  "spine-joint-care": { title: "Spine & Joint care", seoTitle: "Spine & Joint care - Keva Ayurveda", publishedAt: "2022-03-07T02:26:12+00:00", modifiedAt: "2025-06-17T10:55:53+00:00" },
  "panchakarma-treatment": { title: "Panchakarma treatment", seoTitle: "Panchakarma treatment - Keva Ayurveda", publishedAt: "2022-03-07T02:26:26+00:00", modifiedAt: "2025-06-17T11:03:10+00:00" },
  "skin-care": { title: "Skin Care", seoTitle: "Skin Care - Keva Ayurveda", publishedAt: "2022-03-07T02:26:40+00:00", modifiedAt: "2025-06-17T11:05:36+00:00" },
  "insomnia-stress-management": { title: "Insomnia & stress management", seoTitle: "Insomnia & stress management - Keva Ayurveda", publishedAt: "2022-03-07T02:26:52+00:00", modifiedAt: "2025-06-17T11:08:10+00:00" },
  "cholesterol-management": { title: "Cholesterol Management", seoTitle: "Cholesterol Management - Keva Ayurveda", publishedAt: "2022-03-07T02:27:05+00:00", modifiedAt: "2025-06-17T11:22:39+00:00" },
  "infertility-management": { title: "Infertility Management", seoTitle: "Infertility Management - Keva Ayurveda", publishedAt: "2022-03-07T02:27:19+00:00", modifiedAt: "2025-06-17T11:00:25+00:00" },
  "hair-care": { title: "Hair Care", seoTitle: "Hair Care - Keva Ayurveda", publishedAt: "2022-03-07T02:27:32+00:00", modifiedAt: "2025-06-17T11:11:35+00:00" },
  "paralysis-management": { title: "Paralysis Management", seoTitle: "Paralysis Management - Keva Ayurveda", publishedAt: "2022-05-10T14:36:47+00:00", modifiedAt: "2025-06-17T11:18:01+00:00" },
  "parkinson-management": { title: "Parkinson Management", seoTitle: "Parkinson Management - Keva Ayurveda", publishedAt: "2022-05-10T14:37:22+00:00", modifiedAt: "2025-06-17T11:13:46+00:00" },
  "women-care": { title: "Women Care", seoTitle: "Women Care - Keva Ayurveda", publishedAt: "2022-05-10T14:51:05+00:00", modifiedAt: "2025-06-17T11:15:58+00:00" },
  "piles-ayurveda-treatment": { title: "Piles Ayurveda Treatment", seoTitle: "Piles Ayurveda Treatment - Keva Ayurveda", publishedAt: "2022-12-04T09:43:05+00:00", modifiedAt: "2022-12-25T05:45:48+00:00" },
};

/** Head tags for a speciality page, or null for a slug the live site did not have. */
export function specialitySeo(slug: string, description: string): SeoPage | null {
  const live = specialities[slug];
  return live ? { path: `/${slug}`, description, ...live } : null;
}

export const specialitySeoSlugs = Object.keys(specialities);
