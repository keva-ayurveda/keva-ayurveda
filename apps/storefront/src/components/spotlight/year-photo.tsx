import Image from "next/image";
import { cn } from "@/lib/cn";
import type { GrowthPhoto, GrowthYear } from "@/content/spotlight";
import { Laurel } from "./laurel";
import { TeamPortrait } from "./team-portrait";

const GROUND = "bg-[radial-gradient(circle_at_50%_35%,var(--color-forest-700),var(--color-forest-950)_75%)]";

/** Whether a year has a picture of its own (photos or the team); without one, its award stands in (see `Honour`). */
export const hasPicture = (y: GrowthYear) => y.photos === "team" || y.photos.length > 0;

/**
 * A year's picture: its photos, the team, or its award in a laurel; then any prints, the year and the caption.
 * `compact` is the short, wide frame of the phone timeline: no year number (the rail shows it), and the prints sit beside
 * the photos instead of over them, and the caption under the frame, so nobody in a picture is cut off or covered (Keva, 27 Dec 2026).
 */
export function YearPhoto({ year: y, sizes, compact, className }: { year: GrowthYear; sizes: string; compact?: boolean; className?: string }) {
  if (compact) {
    return (
      <figure className={className}>
        <div className={cn("relative aspect-[16/10] overflow-hidden rounded-2xl shadow-soft sm:aspect-[2/1]", GROUND)}>
          <Picture year={y} sizes={sizes} compact />
        </div>
        {y.caption && <figcaption className="mt-2 text-[13px] leading-snug text-ink-soft">{y.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <figure className={cn("relative size-full overflow-hidden", GROUND, className)}>
      <Picture year={y} sizes={sizes} />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-forest-950/90 via-forest-950/40 to-transparent" />
      {y.prints && (
        <div className="absolute right-4 top-4 flex w-[42%] flex-col items-end gap-3 sm:right-6 sm:top-6">
          {y.prints.map((p) => (
            <span key={p.src} className={cn("relative block w-full rotate-2 bg-white p-1.5 shadow-lift", p.wide ? "aspect-[3/2] max-w-60" : "aspect-[10/11] max-w-48")}>
              <span className="relative block size-full">
                <Image src={p.src} alt={p.alt} fill sizes="15rem" className="object-contain" />
              </span>
            </span>
          ))}
        </div>
      )}
      <figcaption className="absolute inset-x-0 bottom-0 p-5 text-ivory sm:p-7">
        <span aria-hidden className="block font-display text-7xl leading-none tabular-nums sm:text-8xl">{y.year}</span>
        {y.caption && <span className="mt-2 block pr-6 text-sm text-ivory/85">{y.caption}</span>}
      </figcaption>
    </figure>
  );
}

/** The award of a year without a picture, in a small laurel: the phone timeline's stand-in for the card. */
export function Honour({ year: y, className }: { year: GrowthYear; className?: string }) {
  if (!y.honour) return null;
  return (
    <div className={cn("flex items-center gap-4 rounded-2xl px-4 py-3 text-ivory", GROUND, className)}>
      <Laurel className="w-16 shrink-0 text-brass" />
      <div className="min-w-0">
        <p className="text-balance font-display text-base leading-tight">{y.honour.title}</p>
        <p className="mt-1 text-xs text-brass">{y.honour.by}</p>
      </div>
    </div>
  );
}

function Picture({ year: y, sizes, compact }: { year: GrowthYear; sizes: string; compact?: boolean }) {
  if (y.photos === "team") return <TeamPortrait className="absolute inset-x-0 bottom-0 h-[78%] sm:h-[78%] lg:h-[78%]" />;

  const [first] = y.photos;
  if (!first) {
    // Decorative: the award is in the year's own list of points.
    return (
      <div aria-hidden className="absolute inset-x-0 top-0 grid h-3/4 place-items-center px-6">
        <div className="relative w-full max-w-md">
          <Laurel className="w-full text-brass" />
          <div className="absolute inset-0 flex flex-col items-center justify-center px-[23%] text-center">
            <p className="text-balance font-display text-lg leading-tight text-ivory sm:text-2xl lg:text-xl xl:text-2xl">{y.honour?.title}</p>
            <p className="mt-2 text-balance text-xs text-brass sm:text-sm">{y.honour?.by}</p>
          </div>
        </div>
      </div>
    );
  }
  if (first.mount) {
    return (
      <div className={cn("absolute inset-x-0 top-0 grid place-items-center px-6", compact ? "h-full py-3" : "h-[66%] pb-2 pt-6 sm:h-3/4 sm:p-10")}>
        <span className={cn("relative block aspect-square bg-white p-3 shadow-lift sm:p-4", compact ? "h-full p-2" : "w-[74%] max-w-sm sm:w-full")}>
          <span className="relative block size-full">
            <Image src={first.src} alt={first.alt} fill sizes="24rem" className="object-contain" />
          </span>
        </span>
      </div>
    );
  }
  // the short frame: every picture of the year, prints included, in equal cells two to a row (an odd one takes a full row)
  const cells: readonly GrowthPhoto[] = compact ? [...y.photos, ...(y.prints ?? [])] : y.photos;
  if (cells.length === 1) return <Photo photo={first} sizes={sizes} className="absolute inset-0" />;
  if (compact) {
    return (
      <div className="absolute inset-0 grid auto-rows-fr grid-cols-2 gap-1">
        {cells.map((p, i) => <Photo key={p.src} photo={p} sizes={sizes} className={cn("relative", cells.length % 2 === 1 && i === 0 && "col-span-2")} />)}
      </div>
    );
  }
  return (
    <div className="absolute inset-0 grid grid-cols-2 grid-rows-[3fr_2fr] gap-1.5">
      {y.photos.map((p, i) => <Photo key={p.src} photo={p} sizes={sizes} className={cn("relative", i === 0 && "col-span-2")} />)}
    </div>
  );
}

function Photo({ photo: p, sizes, className }: { photo: GrowthPhoto; sizes: string; className?: string }) {
  return (
    <span className={cn("block overflow-hidden", className)}>
      <Image src={p.src} alt={p.alt} fill sizes={sizes} className={p.cutout ? "object-contain object-bottom pt-8" : "object-cover"} style={{ objectPosition: p.position }} />
    </span>
  );
}
