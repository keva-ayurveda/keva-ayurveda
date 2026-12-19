import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HealingStoriesPage } from "@/components/testimonials/healing-stories-page";
import { healingStories, healingStoryGroup } from "@/content/testimonials";

type Props = { params: Promise<{ slug: string }> };

export const generateStaticParams = () => healingStories.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const group = healingStoryGroup((await params).slug);
  if (!group) return {};
  return {
    title: `${group.title} Healing Stories`,
    description: `Patient testimonials for ${group.title} at Keva Ayurveda, as posted on Practo and Google.`,
    alternates: { canonical: `/testimonials/${group.slug}` },
  };
}

/* One speciality's stories. Copy lives in src/content/testimonials.ts. */
export default async function SpecialityTestimonialsPage({ params }: Props) {
  const group = healingStoryGroup((await params).slug);
  if (!group) notFound();
  return <HealingStoriesPage group={group} />;
}
