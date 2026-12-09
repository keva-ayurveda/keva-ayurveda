import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/container";
import { ChallengePanel } from "@/components/yoga/challenge-panel";
import { challengeLevels, challengePage, intensityLabels } from "@/content/yoga-challenge";
import { site } from "@/content/site";
import { getYogaEnabled } from "@/lib/yoga";

/*
 * /yoga/challenge: the free 21-day challenge. Free and gated by the `yoga_courses` flag only (flag off: 404).
 * The page itself is static words; everything about the visitor (sign-in, quiz, run, calendar) is the client
 * ChallengePanel, which reads it from the API after the page loads. Quiz answers never reach a URL (see level-quiz.tsx).
 */

export async function generateMetadata(): Promise<Metadata> {
  if (!(await getYogaEnabled())) return { robots: { index: false, follow: false } };
  const path = `${site.yogaPath}/challenge`;
  return {
    title: challengePage.metaTitle,
    description: challengePage.metaDescription,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      title: `${challengePage.metaTitle} | ${site.name}`,
      description: challengePage.metaDescription,
      url: path,
      siteName: site.name,
    },
  };
}

export default async function YogaChallengePage() {
  if (!(await getYogaEnabled())) notFound();

  return (
    <>
      <section aria-labelledby="challenge-title" className="pt-12 sm:pt-16 lg:pt-20">
        <Container className="max-w-4xl">
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">{challengePage.eyebrow}</p>
          <h1 id="challenge-title" className="text-balance font-display text-4xl font-semibold text-forest-900 sm:text-6xl">
            {challengePage.title}
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">{challengePage.intro}</p>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            {challengePage.notAdvice} {challengePage.doctor}
          </p>
        </Container>
      </section>

      <section aria-labelledby="levels-title" className="py-12 sm:py-16">
        <Container className="max-w-4xl">
          <h2 id="levels-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            {challengePage.levelsTitle}
          </h2>
          <p className="mt-3 text-base text-ink-soft">{challengePage.levelsIntro}</p>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {challengeLevels.map((l) => (
              <li key={l.id} className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
                <h3 className="font-display text-xl font-semibold text-forest-900">{l.name}</h3>
                <p className="mt-2 text-[15px] text-forest-900">{challengePage.minutesLine(l.minutes)}</p>
                <p className="text-[15px] text-ink-soft">{challengePage.intensityLine(l.intensity, intensityLabels[l.intensity] ?? "")}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section aria-labelledby="how-title" className="bg-sage/25 py-12 sm:py-16">
        <Container className="max-w-4xl">
          <h2 id="how-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            {challengePage.howTitle}
          </h2>
          <ol className="mt-6 list-decimal space-y-3 pl-6 text-base leading-relaxed text-forest-900 sm:text-lg">
            {challengePage.how.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ol>
        </Container>
      </section>

      <section aria-label="Join the challenge" className="py-12 pb-20 sm:py-16">
        <Container className="max-w-4xl">
          <ChallengePanel />
        </Container>
      </section>
    </>
  );
}
