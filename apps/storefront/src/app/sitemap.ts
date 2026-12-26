import { integratedCareSeo } from "@/content/integrated-care";
import { bestDoctorSeo } from "@/content/best-doctor";
import type { MetadataRoute } from "next";
import { getBlogCategories, getBlogSlugs } from "@/lib/blog";
import { covidSeo } from "@/content/covid";
import { franchiseSeo } from "@/content/franchise";
import { franchiseApplicationSeo } from "@/content/franchise-application";
import { homeCareSeo } from "@/content/home-care";
import { swarnabinduSeo } from "@/content/swarnabindu";
import { homeRemediesSeo } from "@/content/home-remedies";
import { facialsSeo } from "@/content/ayurveda-facials";
import { bodyAnalysisSeo } from "@/content/body-analysis";
import { medicinesSeo } from "@/content/medicines";
import { caseStudiesSeo } from "@/content/case-studies";
import { diseaseLinks, diseasePath } from "@/content/disease-links";
import { additionalSeo, diseasesSeo } from "@/content/diseases-index";
import { doctors } from "@/content/home";
import { insuranceSeo } from "@/content/insurance";
import { branchPages, branchPath } from "@/content/branches";
import { branchSeo, contactSeo } from "@/content/locations";
import { retreatSeo } from "@/content/retreat";
import { getYogaEnabled, getYogaSlugs } from "@/lib/yoga";
import { bookingHref, site } from "@/content/site";
import { treatmentHubs, treatmentPath } from "@/content/treatments";
import { specialityPages } from "@/content/specialityPages";
import { aboutSeo, specialitySeo } from "@/content/legacy-page-seo";

/*
 * /sitemap.xml. Lists the home page, /blog, every category with published posts and every published post (docs/plans/
 * 2026-12-05-blog-migration.md, "SEO details"). Post URLs come from the API's slug list, cached with the
 * rest of the blog; with no API configured the sitemap is just the two fixed entries.
 * The treatment pages, the speciality pages, the about page and the other clinic pages are listed too. Old WordPress URLs are in /legacy-sitemap.xml.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = site.url.replace(/\/+$/, "");
  const [posts, categories] = await Promise.all([getBlogSlugs(), getBlogCategories()]);
  const yoga = (await getYogaEnabled()) ? await getYogaSlugs() : null;
  const newest = posts.reduce<string | undefined>((max, p) => (!max || p.updatedAt > max ? p.updatedAt : max), undefined);

  return [
    { url: `${base}/` },
    { url: `${base}/faqs` },
    { url: `${base}${bookingHref}` },
    { url: `${base}${integratedCareSeo.path}`, lastModified: integratedCareSeo.modifiedAt },
    // Healing stories: every speciality on the one page.
    { url: `${base}/testimonials` },
    { url: `${base}/terms-privacy-policy` },
    { url: `${base}/disclaimer` },
    ...treatmentHubs.flatMap((hub) => [
      { url: `${base}/${hub.slug}`, lastModified: hub.modifiedAt },
      ...hub.items.map((t) => ({ url: `${base}${treatmentPath(t.id)}`, lastModified: hub.modifiedAt })),
    ]),
    // The 12 speciality pages, the about page and the full treatment list.
    ...specialityPages.map((p) => {
      const modified = specialitySeo(p.slug, "")?.modifiedAt;
      return { url: `${base}/${p.slug}`, ...(modified ? { lastModified: modified } : {}) };
    }),
    { url: `${base}${aboutSeo.path}`, lastModified: aboutSeo.modifiedAt },
    { url: `${base}/treatment` },
    { url: `${base}${insuranceSeo.path}`, lastModified: insuranceSeo.modifiedAt },
    { url: `${base}${contactSeo.path}`, lastModified: contactSeo.modifiedAt },
    // One page per branch (content/branches.ts).
    ...branchPages.map((b) => ({ url: `${base}${branchPath(b)}`, lastModified: branchSeo(b).modifiedAt })),
    { url: `${base}${retreatSeo.path}` },
    { url: `${base}${covidSeo.path}`, lastModified: covidSeo.modifiedAt },
    { url: `${base}${franchiseSeo.path}`, lastModified: franchiseSeo.modifiedAt },
    { url: `${base}${franchiseApplicationSeo.path}`, lastModified: franchiseApplicationSeo.modifiedAt },
    { url: `${base}${homeCareSeo.path}`, lastModified: homeCareSeo.modifiedAt },
    ...[swarnabinduSeo, facialsSeo, bodyAnalysisSeo, caseStudiesSeo, medicinesSeo, homeRemediesSeo, bestDoctorSeo].map((p) => ({ url: `${base}${p.path}`, lastModified: p.modifiedAt })),
    // The two disease lists and every disease's own page.
    { url: `${base}${diseasesSeo.path}`, lastModified: diseasesSeo.modifiedAt },
    { url: `${base}${additionalSeo.path}`, lastModified: additionalSeo.modifiedAt },
    ...diseaseLinks.map((d) => ({ url: `${base}${diseasePath(d.slug)}` })),
    // The doctors list and every doctor's own page.
    { url: `${base}/doctors` },
    ...doctors.map((d) => ({ url: `${base}/doctors/${d.slug}` })),
    { url: `${base}/blog`, ...(newest ? { lastModified: newest } : {}) },
    ...categories.map((c) => ({ url: `${base}/category/${c.slug}`, lastModified: c.updatedAt })),
    ...posts.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.updatedAt })),
    // Yoga pages only while the `yoga_courses` flag is on.
    ...(yoga
      ? [
          { url: `${base}${site.yogaPath}` },
          { url: `${base}${site.yogaPath}/courses` },
          ...yoga.map((c) => ({ url: `${base}${site.yogaPath}/courses/${c.slug}`, lastModified: c.updatedAt })),
        ]
      : []),
  ];
}
