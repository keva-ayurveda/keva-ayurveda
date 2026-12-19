import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Quote } from "lucide-react";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { cn } from "@/lib/cn";
import { bookingHref } from "@/content/site";
import { healingStories, healingStoriesNote, type HealingStory, type HealingStoryGroup } from "@/content/testimonials";

/** Where the page for all stories and each speciality's page live. */
export const HEALING_STORIES_PATH = "/testimonials";
export const healingStoriesPath = (slug?: string) => (slug ? `${HEALING_STORIES_PATH}/${slug}` : HEALING_STORIES_PATH);

/** How many stories each speciality shows on the page for all; the rest are on its own page. */
const PREVIEW = 3;

/** Brand marks beside a story, as in the home page's reviews. */
const LOGOS: Record<string, { src: string; w: number; h: number }> = {
  Practo: { src: "/logos/practo.svg", w: 61, h: 14 },
  Lybrate: { src: "/logos/lybrate.webp", w: 51, h: 16 },
  Google: { src: "/logos/google-g.svg", w: 16, h: 16 },
};

function StoryCard({ story }: { story: HealingStory }) {
  const logo = story.source ? LOGOS[story.source] : undefined;
  return (
    <li className="mb-4 break-inside-avoid sm:mb-5">
      <figure className="rounded-2xl border border-forest-900/10 bg-white/85 p-5 shadow-soft sm:p-6">
        <Quote aria-hidden className="size-6 text-sage" strokeWidth={1.75} />
        <blockquote className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-forest-900/90">{story.text}</blockquote>
        <figcaption className="mt-4 flex items-center justify-between gap-3 border-t border-forest-900/10 pt-3">
          <span className="text-sm font-semibold text-forest-900">{story.name}</span>
          {logo && story.source && (
            <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-soft">
              <Image src={logo.src} alt="" width={logo.w} height={logo.h} className="h-4 w-auto" />
              {story.source === "Google" ? "Google" : <span className="sr-only">{story.source}</span>}
            </span>
          )}
        </figcaption>
      </figure>
    </li>
  );
}

/** The stories in two or three columns of uneven-height cards; one column on phones. */
function StoryList({ stories }: { stories: HealingStory[] }) {
  return (
    <ul className="columns-1 gap-4 sm:gap-5 md:columns-2 xl:columns-3">
      {stories.map((s) => (
        <StoryCard key={`${s.name}-${s.text.slice(0, 32)}`} story={s} />
      ))}
    </ul>
  );
}

/**
 * Healing Stories (patient testimonials). With `group` it is one speciality's page with all its stories; without,
 * every speciality in turn with its first few stories and a link to the rest.
 * The row of speciality links is the sub-menu: the current one is filled, and it scrolls sideways on phones.
 */
export function HealingStoriesPage({ group }: { group?: HealingStoryGroup }) {
  const title = group ? `${group.title} Healing Stories` : "Healing Stories";
  const tabs = [{ label: "All", href: healingStoriesPath(), here: !group }, ...healingStories.map((g) => ({ label: g.title, href: healingStoriesPath(g.slug), here: g.slug === group?.slug }))];

  return (
    <>
      <section className="pt-4 sm:pt-6">
        <Container>
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-950 hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              {group ? (
                <>
                  <li>
                    <Link href={healingStoriesPath()} className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-950 hover:underline">
                      Healing Stories
                    </Link>
                  </li>
                  <li aria-hidden>/</li>
                  <li aria-current="page" className="text-forest-900">{group.title}</li>
                </>
              ) : (
                <li aria-current="page" className="text-forest-900">Healing Stories</li>
              )}
            </ol>
          </nav>

          <h1 className="mt-3 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-ink-soft">{healingStoriesNote}</p>

          <nav aria-label="Healing stories by speciality" className="mt-6">
            <ul className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {tabs.map((t) => (
                <li key={t.href} className="shrink-0">
                  <Link
                    href={t.href}
                    aria-current={t.here ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors duration-200",
                      t.here ? "border-sage bg-sage text-forest-950" : "border-forest-900/20 bg-white/60 text-forest-900 hover:border-forest-900",
                    )}
                  >
                    {t.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </Container>
      </section>

      <section className="py-8 sm:py-12">
        <Container>
          {group ? (
            <>
              <StoryList stories={group.stories} />
              {group.href && (
                <Link href={group.href} className="group mt-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-gold-700 underline-offset-4 hover:underline">
                  About {group.title} at Keva Ayurveda
                  <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              )}
            </>
          ) : (
            <div className="space-y-12 sm:space-y-16">
              {healingStories.map((g) => (
                <section key={g.slug} aria-labelledby={`stories-${g.slug}`}>
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b border-forest-900/15 pb-3">
                    <h2 id={`stories-${g.slug}`} className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">
                      {g.title}
                    </h2>
                    <Link href={healingStoriesPath(g.slug)} className="group inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-gold-700 underline-offset-4 hover:underline">
                      Read all {g.stories.length}
                      <span className="sr-only">: {g.title} healing stories</span>
                      <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                  <StoryList stories={g.stories.slice(0, PREVIEW)} />
                </section>
              ))}
            </div>
          )}
        </Container>
      </section>

      <section className="bg-sage/25 py-12 sm:py-16">
        <Container className="flex flex-col items-center text-center">
          <h2 className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">Start your own healing story</h2>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-soft">Talk to a Keva Ayurveda doctor about your condition.</p>
          <CtaLink href={`${bookingHref}?from=testimonials`} className="mt-6">
            Book an appointment
          </CtaLink>
        </Container>
      </section>
    </>
  );
}
