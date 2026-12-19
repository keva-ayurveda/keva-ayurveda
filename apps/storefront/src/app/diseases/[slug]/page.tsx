import type { Metadata } from "next";
import { Suspense } from "react";
import { PageFallback } from "@/components/ui/page-fallback";
import { notFound } from "next/navigation";
import { DiseaseLanding } from "@/components/diseases/disease-landing";
import { diseasePath } from "@/content/disease-links";
import { diseases, getDisease } from "@/content/diseases";
import { site } from "@/content/site";

export function generateStaticParams() {
  return diseases.map((c) => ({ slug: c.slug }));
}

/** Indexable, with the page's own address as its canonical URL. */
export async function generateMetadata({ params }: PageProps<"/diseases/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = getDisease(slug);
  if (!c) return {};
  return {
    title: c.condition,
    description: c.intro.slice(0, 160),
    alternates: { canonical: `${site.url.replace(/\/+$/, "")}${diseasePath(c.slug)}` },
  };
}

/** The slug is read inside Suspense so the page shell can render at once (Next's instant-navigation rule). */
async function DiseaseContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = getDisease(slug);
  if (!c) notFound();
  return <DiseaseLanding disease={c} />;
}

export default function DiseasePageRoute({ params }: PageProps<"/diseases/[slug]">) {
  return (
    <Suspense fallback={<PageFallback />}>
      <DiseaseContent params={params} />
    </Suspense>
  );
}
