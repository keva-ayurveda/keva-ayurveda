import type { Metadata } from "next";
import { Suspense } from "react";
import { PageFallback } from "@/components/ui/page-fallback";
import { notFound } from "next/navigation";
import { SpecialityPageView } from "@/components/speciality/speciality-page";
import { getSpeciality, specialityPages } from "@/content/specialityPages";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { specialitySeo } from "@/content/legacy-page-seo";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export function generateStaticParams() {
  return specialityPages.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const s = getSpeciality(slug);
  if (!s) return {};
  const description = s.subtitle.slice(0, 160);
  // Title, canonical and breadcrumb as on the live page; a speciality the live site did not have keeps the plain title.
  const seo = specialitySeo(slug, description);
  return seo ? pageMetadata(seo, blogSeoSite) : { title: s.title, description, alternates: { canonical: `/${slug}` } };
}

async function SpecialityContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = getSpeciality(slug);
  if (!s) notFound();
  const seo = specialitySeo(slug, s.subtitle.slice(0, 160));
  return (
    <>
      {seo && <JsonLd data={serializeJsonLd(pageJsonLd(seo, blogSeoSite))} />}
      <SpecialityPageView page={s} />
    </>
  );
}

/*
 * This route catches every one-segment URL that has no page of its own, so an unknown slug must be rejected
 * before anything streams. Checked inside Suspense, the shell went out first with status 200, and every missing
 * URL became a "soft 404" (SEO parity audit, 21 Dec 2026). The known slugs are prerendered by generateStaticParams,
 * so awaiting params here does not slow them down. `instant = false` tells Next this is intended (as on
 * /doctors/<slug>), so the dev overlay stops reporting it.
 */
export const instant = false;

export default async function SpecialityPage({ params }: PageProps<"/[slug]">) {
  const { slug } = await params;
  if (!getSpeciality(slug)) notFound();
  return (
    <Suspense fallback={<PageFallback />}>
      <SpecialityContent params={params} />
    </Suspense>
  );
}
