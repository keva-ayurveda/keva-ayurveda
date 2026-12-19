import type { Metadata } from "next";
import { Suspense } from "react";
import { PageFallback } from "@/components/ui/page-fallback";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { TreatmentPageView } from "@/components/treatments/treatment-page";
import { findTreatment, otherTreatments, treatmentEntries } from "@/content/treatments";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { treatmentHero, treatmentJsonLd, treatmentMetadata } from "@/lib/treatment-seo";

/*
 * One page per treatment, /treatment/<id>, for the treatments of both lists. All of them are known at
 * build time, so every page is prerendered; any other slug is a 404. Copy lives in src/content/treatments.
 */
export function generateStaticParams() {
  return treatmentEntries.map(({ treatment }) => ({ slug: treatment.id }));
}

export async function generateMetadata({ params }: PageProps<"/treatment/[slug]">): Promise<Metadata> {
  const entry = findTreatment((await params).slug);
  return entry ? treatmentMetadata(entry, blogSeoSite) : {};
}

/** The slug is read inside Suspense so the page shell renders at once (Next's instant-navigation rule). */
async function TreatmentContent({ params }: { params: Promise<{ slug: string }> }) {
  const entry = findTreatment((await params).slug);
  if (!entry) notFound();
  return (
    <>
      <JsonLd data={serializeJsonLd(treatmentJsonLd(entry, blogSeoSite))} />
      <TreatmentPageView entry={entry} hero={treatmentHero(entry)} others={otherTreatments(entry)} />
    </>
  );
}

export default function TreatmentPage({ params }: PageProps<"/treatment/[slug]">) {
  return (
    <Suspense fallback={<PageFallback />}>
      <TreatmentContent params={params} />
    </Suspense>
  );
}
