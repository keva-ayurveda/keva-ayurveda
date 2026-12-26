import { cn } from "@/lib/cn";
import { growthYears, spotlightStats, yearMarks } from "@/content/spotlight";

/**
 * The fifteen years as one ruler: a tick per year, and above each tick what that year brought (a new centre, an
 * NABH accreditation, an award). Each tick is a link to that year's entry further down the page. Under it, the
 * counts the marks add up to, read from the same content so the two can never disagree.
 */
export function YearRuler({ className }: { className?: string }) {
  const stats = spotlightStats();
  const counts = [
    { value: stats.years, label: "years" },
    { value: stats.centres, label: "centres" },
    { value: stats.nabh, label: "NABH accreditations" },
    { value: stats.awards, label: "awards and recognitions" },
  ];
  return (
    <div className={cn("rounded-3xl border border-forest-900/10 bg-ivory/80 p-5 shadow-soft sm:p-7 lg:p-8", className)}>
      <ol className="grid grid-cols-16" aria-label="The years, 2011 to 2026; each one links to its entry below">
        {growthYears.map((y) => {
          const marks = yearMarks(y);
          // Phones label every fifth year from 2011 (’11, ’16, ’21, ’26); wide screens label every year.
          const major = (y.year - growthYears[0]!.year) % 5 === 0;
          const read = [marks.centre && "new centre", marks.nabh && "NABH accreditation", marks.award && "award"].filter(Boolean).join(", ");
          return (
            <li key={y.year} className="flex flex-col items-center">
              <a
                href={`#year-${y.year}`}
                className="group flex w-full cursor-pointer flex-col items-center rounded-lg pb-1 pt-2 outline-offset-2 transition-colors hover:bg-sage/30"
                aria-label={`${y.year}, ${y.title}${read ? `: ${read}` : ""}`}
              >
                {/* what the year brought, stacked above its tick */}
                <span aria-hidden className="flex h-9 flex-col-reverse items-center justify-start gap-1">
                  {marks.centre && <span className="size-2.5 rounded-full bg-forest-900" />}
                  {marks.nabh && <span className="size-2.5 rounded-full border-[1.5px] border-forest-900 bg-ivory" />}
                  {marks.award && <span className="size-1.5 rounded-full bg-gold-500" />}
                </span>
                <span aria-hidden className={cn("mt-1 w-px bg-forest-900/50 transition-colors group-hover:bg-forest-900", major ? "h-5" : "h-3")} />
                <span aria-hidden className="mt-1.5 font-display text-[11px] tabular-nums text-forest-900/70 sm:text-xs lg:text-sm">
                  <span className="lg:hidden">{major ? `’${String(y.year).slice(2)}` : "\u00a0"}</span>
                  <span className="hidden lg:inline">{y.year}</span>
                </span>
              </a>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 flex flex-col gap-4 border-t border-forest-900/10 pt-5 sm:flex-row sm:items-end sm:justify-between">
        <dl className="flex flex-wrap gap-x-7 gap-y-3">
          {counts.map((c) => (
            <div key={c.label} className="flex items-baseline gap-2">
              <dd className="order-1 font-display text-3xl leading-none tabular-nums text-forest-900 sm:text-4xl">{c.value}</dd>
              <dt className="order-2 text-sm text-ink-soft">{c.label}</dt>
            </div>
          ))}
        </dl>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-soft" aria-label="Key to the marks">
          <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full bg-forest-900" />New centre</li>
          <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full border-[1.5px] border-forest-900 bg-ivory" />NABH accreditation</li>
          <li className="flex items-center gap-2"><span aria-hidden className="size-1.5 rounded-full bg-gold-500" />Award</li>
        </ul>
      </div>
    </div>
  );
}
