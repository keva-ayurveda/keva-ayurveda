import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/container";
import { DailySession } from "@/components/yoga/daily-session";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { CHALLENGE_DAYS, challengeDay } from "@/content/yoga-challenge";
import { site } from "@/content/site";
import { getYogaEnabled } from "@/lib/yoga";

/*
 * /yoga/challenge/day/<n>, n from 1 to 21. Private: not indexed, not in the sitemap, and the title never holds
 * anything about the visitor. The day in the URL only picks which day's words to show; the API decides the day a
 * check-in is saved for (see DailySession).
 */
export const metadata: Metadata = {
  title: "Challenge day",
  robots: { index: false, follow: false },
};

export default function YogaChallengeDayPage({ params }: PageProps<"/yoga/challenge/day/[day]">) {
  return (
    <Suspense
      fallback={
        <Container className="max-w-4xl pb-20 pt-8 sm:pt-12">
          <div aria-hidden className="h-48 w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
        </Container>
      }
    >
      <Day params={params} />
    </Suspense>
  );
}

async function Day({ params }: Pick<PageProps<"/yoga/challenge/day/[day]">, "params">) {
  const { day } = await params;
  if (!(await getYogaEnabled())) notFound();
  const n = Number(day);
  if (!/^\d{1,2}$/.test(day) || n < 1 || n > CHALLENGE_DAYS) notFound();

  return (
    <section aria-labelledby="day-title" className="pb-20 pt-8 sm:pt-12">
      <Container className="max-w-4xl">
        <Breadcrumbs
          className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
          items={[
            { name: "Home", href: "/" },
            { name: "Yoga", href: site.yogaPath },
            { name: "Challenge", href: `${site.yogaPath}/challenge` },
            { name: challengeDay.title(n), href: `${site.yogaPath}/challenge/day/${n}` },
          ]}
        />
        <h1 id="day-title" className="mt-6 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
          {challengeDay.title(n)}
        </h1>
        <div className="mt-6">
          <DailySession day={n} />
        </div>
      </Container>
    </section>
  );
}
