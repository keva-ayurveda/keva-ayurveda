import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CampaignLanding } from "@/components/campaign/campaign-landing";
import { campaigns, getCampaign } from "@/content/campaigns";

export function generateStaticParams() {
  return campaigns.map((c) => ({ slug: c.slug }));
}

/** Ad landing pages stay out of search results. */
export async function generateMetadata({ params }: PageProps<"/diseases/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = getCampaign(slug);
  if (!c) return {};
  return {
    title: c.condition,
    description: c.intro.slice(0, 160),
    robots: { index: false, follow: false },
  };
}

/** The slug is read inside Suspense so the page shell can render at once (Next's instant-navigation rule). */
async function CampaignContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = getCampaign(slug);
  if (!c) notFound();
  return <CampaignLanding campaign={c} />;
}

export default function ConditionCampaignPage({ params }: PageProps<"/diseases/[slug]">) {
  return (
    <Suspense fallback={null}>
      <CampaignContent params={params} />
    </Suspense>
  );
}
