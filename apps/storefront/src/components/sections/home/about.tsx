import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Icon } from "@/components/ui/icon";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { aboutPage } from "@/content/home";
import { GrowthJourney } from "@/components/spotlight/growth-journey";
import { spotlightIntro } from "@/content/spotlight";

/**
 * About Us page, built from kevaayurveda.com/about-us:
 * intro → story + registration → journey year by year (scroll-driven) → why choose → explore lists.
 * overflow-clip (not hidden) is kept from the earlier pinned journey; harmless.
 */
export function About() {
  return (
    <>
      {/* Intro on a pinned (parallax) photo */}
      <section aria-labelledby="about-title" className="relative isolate overflow-clip py-12 lg:py-16">
        <div
          aria-hidden
          className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed"
          style={{ backgroundImage: "url('/hero/banner-4.webp')" }}
        />
        <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/90" />
        <Container>
          <Reveal>
            <h1 id="about-title" className="max-w-3xl text-balance text-3xl text-forest-900 sm:text-5xl lg:text-6xl">{aboutPage.title}</h1>
            <span aria-hidden className="mt-4 block h-0.5 w-20 bg-sage" />
            <p className="mt-5 max-w-4xl text-base sm:text-lg leading-relaxed text-ink-soft">{aboutPage.lead}</p>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="What Keva Ayurveda is">
              {aboutPage.services.map((s) => (
                <li key={s} className="rounded-full bg-sage px-4 py-1.5 text-sm font-medium text-forest-950">{s}</li>
              ))}
            </ul>
          </Reveal>

          <div className="mt-10 grid gap-4 lg:grid-cols-2">
            <Reveal>
              <article className="h-full rounded-3xl bg-ivory/90 p-6 shadow-soft sm:p-8">
                <h2 className="font-display text-2xl text-forest-900 sm:text-3xl">About Keva Ayurveda</h2>
                <p className="mt-3 leading-relaxed text-ink-soft">{aboutPage.story}</p>
              </article>
            </Reveal>
            <Reveal delay={120}>
              <article className="flex h-full gap-4 rounded-3xl bg-sage/50 p-6 sm:p-8">
                <ShieldCheck aria-hidden className="mt-1 size-8 shrink-0 text-forest-900" strokeWidth={1.4} />
                <p className="leading-relaxed text-forest-900">{aboutPage.registration}</p>
              </article>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* Journey, year by year */}
      <section aria-labelledby="journey-title" className="relative overflow-clip py-10 lg:py-14">
        <Container>
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">{spotlightIntro.eyebrow}</p>
            <h2 id="journey-title" className="mt-2 max-w-3xl text-balance text-[1.65rem] leading-tight text-forest-900 sm:text-4xl lg:text-5xl">{spotlightIntro.title}</h2>
            <p className="mt-3 max-w-3xl leading-relaxed text-ink-soft">{spotlightIntro.lead}</p>
          </Reveal>
          <div className="mt-8 lg:mt-12">
            <GrowthJourney />
          </div>
        </Container>
      </section>

      <WhyTiles id="why-title" title="Why Choose Keva Ayurveda" items={aboutPage.why} />
      <ExploreLists id="explore-title" title="Explore Keva Ayurveda" groups={aboutPage.explore} />
    </>
  );
}

const HEADING = "text-balance text-center text-[1.65rem] leading-tight text-forest-900 sm:text-4xl lg:text-5xl";

/** Icon tiles on the sage band ("Why Choose Keva Ayurveda"). Also used on /best-ayurveda-hospital-in-india. `wide` lays four tiles in one row on desktop. */
export function WhyTiles({ id, title, items, wide = false, hideTitle = false, className }: { id: string; title: string; items: readonly { title: string; icon: string }[]; wide?: boolean; hideTitle?: boolean; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("bg-sage/25 py-12 lg:py-16", className)}>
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
    <section aria-labelledby={id} className="py-12 lg:py-16">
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
                      <li key={item.label} className="text-[15px] text-ink-soft">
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
