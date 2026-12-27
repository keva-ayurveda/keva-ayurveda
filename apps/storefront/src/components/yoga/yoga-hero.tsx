import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/cn";

type Fact = { label: string; value: string };
type Crumb = { name: string; href: string };

/**
 * The yoga pages' banner, built like the treatment page's (`treatments/treatment-page.tsx`): a photo in a box of
 * fixed height (no layout shift), a soft dark wash at its top for the breadcrumb trail, and a dark panel over its
 * lower edge with the eyebrow, the page's one `h1`, the intro and the actions (`children`). An optional facts strip
 * follows, styled like the speciality pages' numbers. Server-rendered.
 *
 * The panel is 85% opaque forest so its white text keeps well over 4.5:1 wherever it sits, over the light sky of
 * the photo or over the ivory page below it.
 */
export function YogaHero({
  eyebrow,
  title,
  intro,
  image,
  facts,
  breadcrumbs,
  children,
}: {
  eyebrow: string;
  title: string;
  intro?: string | null;
  /** A local photo (public/), shown full width. */
  image: string;
  facts?: Fact[];
  /** The trail over the top of the photo; the last item is the current page. */
  breadcrumbs?: Crumb[];
  children?: React.ReactNode;
}) {
  return (
    <section aria-labelledby="yoga-hero-title" className="relative isolate">
      <div className="relative h-[17rem] overflow-hidden bg-forest-950 sm:h-[24rem] lg:h-[max(30rem,min(33.33vw,70svh))]">
        {/* 1600×1067 photo, the figure in the middle and low in the frame: the crop keeps her in view from 360 px up */}
        <Image src={image} alt="" fill priority sizes="100vw" className="object-cover object-[50%_60%]" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-forest-950/85 via-forest-950/50 to-transparent" />
        {breadcrumbs && breadcrumbs.length > 0 && (
          <Container className="relative pt-3 sm:pt-5">
            <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/90">
              <ol className="flex flex-wrap items-center gap-x-2">
                {breadcrumbs.map((c, i) => {
                  const last = i === breadcrumbs.length - 1;
                  return (
                    <li key={c.href} className={cn("flex min-w-0 items-center gap-x-2", last && "max-w-full")}>
                      {last ? (
                        <span aria-current="page" className="block min-h-11 min-w-0 truncate py-3.5 leading-4 text-white">
                          {c.name}
                        </span>
                      ) : (
                        <>
                          <Link
                            href={c.href}
                            className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline"
                          >
                            {c.name}
                          </Link>
                          <span aria-hidden>/</span>
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
            </nav>
          </Container>
        )}
      </div>

      {/* a low, full-width panel over the lower edge of the photo: words on the left, actions on the right */}
      <Container className="relative -mt-14 sm:-mt-16 lg:-mt-20">
        <div className="rounded-3xl bg-forest-950/85 px-5 py-5 text-white shadow-[0_24px_60px_-28px_rgb(13_31_23/0.7)] backdrop-blur-md sm:px-8 sm:py-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-sage-100">{eyebrow}</p>
              <h1 id="yoga-hero-title" className="mt-1.5 font-display text-2xl font-semibold leading-tight sm:text-3xl lg:text-4xl">
                {title}
              </h1>
              {intro && <p className="mt-2 max-w-3xl text-[0.9375rem] leading-relaxed text-white/90">{intro}</p>}
            </div>
            {children && <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">{children}</div>}
          </div>
        </div>

        {facts && facts.length > 0 && (
          <dl
            className="mt-5 grid overflow-hidden rounded-2xl border border-forest-900/10 bg-sage-100 shadow-soft sm:rounded-3xl"
            style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}
          >
            {facts.map((f, i) => (
              <div key={f.label} className={cn("flex flex-col-reverse px-2 py-4 text-center sm:px-4 sm:py-6", i > 0 && "border-l border-forest-900/10")}>
                <dt className="mt-1.5 text-xs font-medium leading-tight text-ink-soft sm:text-sm">{f.label}</dt>
                <dd className="text-balance font-sans text-lg font-semibold leading-tight tabular-nums text-forest-950 sm:text-3xl">{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Container>
    </section>
  );
}
