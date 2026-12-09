import type { MetadataRoute } from "next";
import { getBlogCategories, getBlogSlugs } from "@/lib/blog";
import { getYogaEnabled, getYogaSlugs } from "@/lib/yoga";
import { site } from "@/content/site";

/*
 * /sitemap.xml. Lists the home page, /blog, every category with published posts and every published post (docs/plans/
 * 2026-12-05-blog-migration.md, "SEO details"). Post URLs come from the API's slug list, cached with the
 * rest of the blog; with no API configured the sitemap is just the two fixed entries.
 * The clinic's other pages are not listed yet: add them here as the wider site migration settles their URLs.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = site.url.replace(/\/+$/, "");
  const [posts, categories] = await Promise.all([getBlogSlugs(), getBlogCategories()]);
  const yoga = (await getYogaEnabled()) ? await getYogaSlugs() : null;
  const newest = posts.reduce<string | undefined>((max, p) => (!max || p.updatedAt > max ? p.updatedAt : max), undefined);

  return [
    { url: `${base}/` },
    { url: `${base}/blog`, ...(newest ? { lastModified: newest } : {}) },
    ...categories.map((c) => ({ url: `${base}/category/${c.slug}`, lastModified: c.updatedAt })),
    ...posts.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.updatedAt })),
    // Yoga pages only while the `yoga_courses` flag is on.
    ...(yoga
      ? [
          { url: `${base}${site.yogaPath}` },
          { url: `${base}${site.yogaPath}/courses` },
          // /yoga/challenge is added by the challenge page task.
          ...yoga.map((c) => ({ url: `${base}${site.yogaPath}/courses/${c.slug}`, lastModified: c.updatedAt })),
        ]
      : []),
  ];
}
