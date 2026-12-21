import type { Metadata } from "next";
import { Suspense } from "react";
import { PageFallback } from "@/components/ui/page-fallback";
import { notFound } from "next/navigation";
import { SpecialityPageView } from "@/components/speciality/speciality-page";
import { getSpeciality, specialityPages } from "@/content/specialityPages";

export function generateStaticParams() {
  return specialityPages.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const s = getSpeciality(slug);
  if (!s) return {};
  return { title: s.title, description: s.subtitle.slice(0, 160) };
}

async function SpecialityContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = getSpeciality(slug);
  if (!s) notFound();
  return <SpecialityPageView page={s} />;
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
