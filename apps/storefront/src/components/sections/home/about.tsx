import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Icon } from "@/components/ui/icon";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { aboutPage } from "@/content/home";
import { SpotlightHero } from "@/components/spotlight/spotlight-hero";
import { RatingsStrip } from "@/components/spotlight/ratings-strip";
import { JourneyChapters } from "@/components/spotlight/journey-chapters";
import { WallOfFame } from "@/components/spotlight/wall-of-fame";
import { GrowthTree } from "@/components/spotlight/growth-tree";
import { SpotlightClosing } from "@/components/spotlight/spotlight-closing";

/**
 * The Spotlight page (served at /about-us): Keva's story from 2011 to 2026.
 * hero (2011 | 2026 and the growth line) → ratings → the about story + registration → the years in four chapters →
 * the wall of fame → the growth tree → the closing vision → why choose → explore lists.
 */
export function About() {
  return (
    <>
      <SpotlightHero />
      <RatingsStrip />

      {/* Who Keva is, before the years: the story card and the registration card from the About page */}
      <section aria-labelledby="about-title" className="relative isolate overflow-clip py-9 sm:py-12 lg:py-16">
        <div
          aria-hidden
          className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed"
          style={{ backgroundImage: "url('/hero/banner-4.webp')" }}
        />
        <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/90" />
        <Container>
          <Reveal>
            <h2 id="about-title" className="max-w-3xl text-balance text-3xl text-forest-900 sm:text-4xl lg:text-5xl">{aboutPage.title}</h2>
            <span aria-hidden className="mt-4 block h-0.5 w-20 bg-sage" />
            <p className="mt-5 max-w-4xl text-base leading-relaxed text-ink-soft sm:text-lg">{aboutPage.lead}</p>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="What Keva Ayurveda is">
              {aboutPage.services.map((s) => (
                <li key={s} className="rounded-full bg-sage px-4 py-1.5 text-sm font-medium text-forest-950">{s}</li>
              ))}
            </ul>
          </Reveal>

          <div className="mt-7 sm:mt-10 grid gap-4 lg:grid-cols-2">
            <Reveal>
              <article className="h-full rounded-3xl bg-ivory/90 p-5 shadow-soft sm:p-8">
                <h3 className="font-display text-2xl text-forest-900 sm:text-3xl">About Keva Ayurveda</h3>
                <p className="mt-3 leading-relaxed text-ink-soft">{aboutPage.story}</p>
              </article>
            </Reveal>
            <Reveal delay={120}>
              {/* phones: the text runs on under the icon, so it keeps the card's full width */}
              <article className="h-full rounded-3xl bg-sage/50 p-5 sm:flex sm:gap-4 sm:p-8">
                <ShieldCheck aria-hidden className="float-left mt-0.5 mr-3 size-9 shrink-0 text-forest-900 sm:float-none sm:mt-1 sm:mr-0 sm:size-8" strokeWidth={1.4} />
                <p className="leading-relaxed text-forest-900">{aboutPage.registration}</p>
              </article>
            </Reveal>
          </div>
        </Container>
      </section>

      <JourneyChapters />
      <WallOfFame />
      <GrowthTree />
      <SpotlightClosing />

      <WhyTiles id="why-title" title="Why Choose Keva Ayurveda" items={aboutPage.why} />
      <ExploreLists id="explore-title" title="Explore Keva Ayurveda" groups={aboutPage.explore} />
    </>
  );
}

const HEADING = "text-balance text-center text-[1.65rem] leading-tight text-forest-900 sm:text-4xl lg:text-5xl";

/** Icon tiles on the sage band ("Why Choose Keva Ayurveda"). Also used on /best-ayurveda-hospital-in-india. `wide` lays four tiles in one row on desktop. */
export function WhyTiles({ id, title, items, wide = false, hideTitle = false, className }: { id: string; title: string; items: readonly { title: string; icon: string }[]; wide?: boolean; hideTitle?: boolean; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("bg-sage/25 py-9 sm:py-12 lg:py-16", className)}>
      <Container>
        <h2 id={id} className={hideTitle ? "sr-only" : HEADING}>{title}</h2>
        <ul className={cn("grid grid-cols-2 gap-3 lg:gap-4", !hideTitle && "mt-8", wide ? "lg:grid-cols-4" : "md:grid-cols-3")}>
          {items.map((w, i) => (
            <li key={w.title}>
              <Reveal delay={(i % 3) * 90} className="h-full">
                <div className="flex h-full flex-col items-center gap-3 rounded-2xl border border-forest-900/10 bg-ivory px-3 py-5 text-center shadow-soft sm:px-4 sm:py-6">
                  <span className="grid size-12 place-items-center rounded-full bg-sage/60 text-forest-900">
                    <Icon name={w.icon} className="size-6" />
                  </span>
                  <span className="text-sm font-medium leading-snug sm:text-base text-forest-900">{w.title}</span>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

export type ExploreItem = string | { label: string; href?: string };

/** Three cards of lists ("Explore Keva Ayurveda"). An item with `href` links to its own page. Also used on /best-ayurveda-hospital-in-india. */
export function ExploreLists({ id, title, groups }: { id: string; title: string; groups: readonly { title: string; items: readonly ExploreItem[] }[] }) {
  return (
    <section aria-labelledby={id} className="py-9 sm:py-12 lg:py-16">
      <Container>
        <h2 id={id} className={HEADING}>{title}</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {groups.map((g, i) => (
            <Reveal key={g.title} delay={i * 100} className="h-full">
              <article className="h-full rounded-3xl border border-forest-900/10 bg-ivory/80 p-6 shadow-soft">
                <h3 className="font-display text-2xl text-forest-900">{g.title}</h3>
                <ul className="mt-4 divide-y divide-forest-900/10">
                  {g.items.map((it) => {
                    const item = typeof it === "string" ? { label: it } : it;
                    return (
                      <li key={item.label} className="text-[0.9375rem] text-ink-soft">
                        {item.href ? (
                          <Link href={item.href} className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2.5 text-forest-900 transition-colors duration-200 hover:text-gold-700">
                            {item.label}
                            <span aria-hidden className="text-gold-700 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
                          </Link>
                        ) : (
                          <span className="block py-2.5">{item.label}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </article>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
