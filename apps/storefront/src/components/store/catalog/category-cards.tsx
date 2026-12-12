import Image from "next/image";
import Link from "next/link";
import {
  Baby,
  Bone,
  Droplets,
  Flower2,
  Leaf,
  Package,
  Pill,
  Scale,
  ShieldPlus,
  Smile,
  Soup,
  Sparkles,
  Star,
  Tag,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { ShopCollection } from "@/lib/catalog";

/** Keva's category names → an icon, for categories without an image. First match wins; Leaf otherwise. */
const ICONS: [RegExp, LucideIcon][] = [
  [/oil|taila/i, Droplets],
  [/baby|kid|child/i, Baby],
  [/joint|bone|spine|pain/i, Bone],
  [/digest|gut/i, Soup],
  [/respirat|lung|breath/i, Wind],
  [/immun/i, ShieldPlus],
  [/weight|metabol/i, Scale],
  [/oral|dental|teeth/i, Smile],
  [/women|fertility/i, Flower2],
  [/kit/i, Package],
  [/supp?li?ment|tablet|capsule/i, Pill],
  [/skin|hair|beauty|body/i, Sparkles],
  [/sale|offer/i, Tag],
  [/featured|best/i, Star],
  [/new/i, Sparkles],
];
const iconFor = (title: string) => ICONS.find(([re]) => re.test(title))?.[1] ?? Leaf;

/** Tile colours for categories without an image, cycled so neighbours differ. */
const TINTS = [
  { tile: "bg-sage-100", chip: "bg-white/70 text-forest-900", text: "text-forest-950", sub: "text-forest-900/70" },
  { tile: "bg-forest-900", chip: "bg-ivory/10 text-sage", text: "text-ivory", sub: "text-ivory/70" },
  { tile: "bg-white", chip: "bg-sage-100 text-forest-900", text: "text-forest-950", sub: "text-ink-soft" },
  { tile: "bg-cream", chip: "bg-white/80 text-forest-900", text: "text-forest-950", sub: "text-forest-900/70" },
];

/**
 * "Shop by category" on /shop: one card per collection, linking to its own page. Scrolls sideways on
 * phones; on larger screens the cards share the row (up to six across).
 */
export function CategoryCards({ categories }: { categories: ShopCollection[] }) {
  return (
    <ul
      aria-label="Product categories"
      className={cn(
        "scrollbar-none -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 scroll-px-4",
        "sm:mx-0 sm:grid sm:snap-none sm:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0",
      )}
    >
      {categories.map((c, i) => {
        const tint = TINTS[i % TINTS.length]!;
        const Icon = iconFor(c.title);
        const count = c.productHandles.length;
        const photo = !!c.imageUrl;
        return (
          <li key={c.handle} className="w-[42%] shrink-0 snap-start sm:w-auto">
            <Link
              href={`/collections/${c.handle}`}
              className={cn(
                "group relative isolate flex aspect-[4/5] flex-col justify-between overflow-hidden rounded-2xl p-4 ring-1 ring-forest-900/[0.06] sm:aspect-[5/4] sm:p-5",
                "transition-shadow duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:shadow-[0_24px_48px_-28px_rgb(13_31_23/0.45)]",
                "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-500",
                photo ? "bg-forest-950" : tint.tile,
              )}
            >
              {photo ? (
                <>
                  <Image
                    src={c.imageUrl!}
                    alt=""
                    fill
                    sizes="(min-width: 1280px) 14rem, (min-width: 640px) 30vw, 42vw"
                    className="-z-10 object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
                  />
                  <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-forest-950/85 via-forest-950/20 to-transparent" />
                  <span />
                </>
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "grid size-11 place-items-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 motion-reduce:group-hover:scale-100",
                    tint.chip,
                  )}
                >
                  <Icon className="size-5" strokeWidth={1.6} />
                </span>
              )}
              <span>
                <span className={cn("block text-balance font-display text-base font-medium leading-tight sm:text-lg", photo ? "text-ivory" : tint.text)}>
                  {c.title}
                </span>
                <span className={cn("mt-1 block text-xs tabular-nums sm:text-[13px]", photo ? "text-ivory/75" : tint.sub)}>
                  {count} {count === 1 ? "product" : "products"}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
