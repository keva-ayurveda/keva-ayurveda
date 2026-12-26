import { Star } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { spotlightRatings } from "@/content/spotlight";

/** The three platforms patients rate Keva on, as a quiet band between the story's opening and its chapters. */
export function RatingsStrip() {
  return (
    <section aria-labelledby="ratings-title" className="border-y border-forest-900/10 bg-ivory py-9 lg:py-12">
      <Container className="grid gap-7 lg:grid-cols-12 lg:items-center lg:gap-10">
        <Reveal className="lg:col-span-4">
          <h2 id="ratings-title" className="text-2xl text-forest-900 sm:text-3xl">{spotlightRatings.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">{spotlightRatings.note}</p>
        </Reveal>
        <ol className="grid gap-3 sm:grid-cols-3 lg:col-span-8">
          {spotlightRatings.items.map((r, i) => (
            <li key={r.platform}>
              <Reveal delay={i * 90} className="h-full">
                <div className="flex h-full items-center gap-5 rounded-2xl border border-forest-900/10 bg-white/60 px-5 py-4">
                  <p className="font-display text-4xl leading-none tabular-nums text-forest-900 sm:text-[2.6rem]">
                    {r.rating.toFixed(1)}
                    <span className="sr-only"> out of 5 on {r.platform}</span>
                  </p>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-forest-900">{r.platform}</p>
                    <Stars value={r.rating} />
                    <p className="mt-1 text-xs text-ink-soft">{r.count.toLocaleString("en-IN")} patient ratings</p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

/** Five stars, filled to the rating (a 4.3 shows four and a third). Decorative: the number beside it is what is read. */
function Stars({ value }: { value: number }) {
  const row = (cls: string) => (
    <span className={`flex w-max gap-0.5 ${cls}`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className="size-4" strokeWidth={1.5} />
      ))}
    </span>
  );
  return (
    <span aria-hidden className="relative mt-1 inline-block text-forest-900/25">
      {row("")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}>
        {row("fill-gold-500 text-gold-700")}
      </span>
    </span>
  );
}
