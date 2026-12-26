import { Container } from "@/components/ui/container";
import { Stagger, StaggerItem } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { wallOfFame } from "@/content/spotlight";
import { Laurel } from "./laurel";

/** Every award and accreditation as a laurel, alternately gold and forest green like the wall on kevaayurveda.com. */
export function WallOfFame() {
  return (
    <section aria-labelledby="fame-title" className="border-t border-forest-900/10 bg-cream/60 py-10 sm:py-14 lg:py-24">
      <Container>
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="fame-title" className="text-balance text-3xl text-forest-900 sm:text-4xl lg:text-5xl">{wallOfFame.title}</h2>
          <p className="mt-3 leading-relaxed text-ink-soft">{wallOfFame.lead}</p>
        </div>
        <Stagger as="ul" gap={0.04} className="mt-7 sm:mt-10 flex flex-wrap justify-center gap-y-7 sm:gap-y-10 lg:mt-14 lg:gap-y-12">
          {wallOfFame.items.map((a, i) => (
            <StaggerItem as="li" key={`${a.year}-${a.title}-${a.by}`} className="w-1/2 px-2 text-center sm:w-1/3 sm:px-4 lg:w-1/5">
              <div className="relative mx-auto w-full max-w-44">
                <Laurel className={cn("w-full", i % 2 ? "text-forest-900" : "text-[#b8923f]")} />
                <p className="absolute inset-0 grid place-items-center font-display text-2xl tabular-nums text-forest-900 sm:text-3xl">{a.year}</p>
              </div>
              <h3 className="mx-auto mt-3 max-w-52 text-balance font-sans text-[0.9375rem] font-semibold leading-snug tracking-normal text-forest-900">{a.title}</h3>
              <p className="mx-auto mt-1 max-w-52 text-balance text-sm leading-snug text-ink-soft">{a.by}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </section>
  );
}
