import Image from "next/image";
import Link from "next/link";
import {
  Baby,
  Bone,
  Droplets,
  Feather,
  Flower2,
  HandHeart,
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
  [/hair/i, Feather],
  [/body|massage/i, HandHeart],
  [/skin|beauty/i, Sparkles],
  [/sale|offer/i, Tag],
  [/featured|best/i, Star],
  [/new/i, Sparkles],
];
export const iconFor = (title: string) => ICONS.find(([re]) => re.test(title))?.[1] ?? Leaf;

/** Tile colours for categories without an image, cycled so neighbours differ. */
const TINTS = [
  { tile: "bg-sage-100", chip: "bg-white/70 text-forest-900", text: "text-forest-950", sub: "text-forest-900/70" },
  { tile: "bg-forest-900", chip: "bg-ivory/10 text-sage", text: "text-ivory", sub: "text-ivory/70" },
  { tile: "bg-white", chip: "bg-sage-100 text-forest-900", text: "text-forest-950", sub: "text-ink-soft" },
  { tile: "bg-cream", chip: "bg-white/80 text-forest-900", text: "text-forest-950", sub: "text-forest-900/70" },
];

/**
 * "Shop by category" on /shop: one square-cornered card per collection, linking to its own page.
 * Scrolls sideways on phones; two across on tablets and four across from laptop width.
 * With `collapseAfter`, cards past that count stay hidden from tablet up until a CategoryReveal parent
 * (group/cats) is expanded; phones always get the full sideways row.
 */
export function CategoryCards({ categories, collapseAfter }: { categories: ShopCollection[]; collapseAfter?: number }) {
  return (
    <ul
      aria-label="Product categories"
      className={cn(
        "scrollbar-none -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 scroll-px-4",
        "sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4 lg:gap-5",
      )}
    >
      {categories.map((c, i) => {
        const tint = TINTS[i % TINTS.length]!;
        const Icon = iconFor(c.title);
        const count = c.productHandles.length;
        const photo = !!c.imageUrl;
        return (
          <li
            key={c.handle}
            className={cn(
              "w-[70%] shrink-0 snap-start sm:w-auto",
              collapseAfter !== undefined && i >= collapseAfter && "sm:hidden sm:group-data-[expanded=true]/cats:block",
            )}
          >
            <Link
              href={`/collections/${c.handle}`}
              className={cn(
                "group relative isolate flex aspect-[4/5] flex-col justify-between overflow-hidden p-5 ring-1 ring-forest-900/[0.06] sm:aspect-[4/3] sm:p-6 lg:aspect-[3/2]",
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
                    sizes="(min-width: 1280px) 20rem, (min-width: 1024px) 25vw, (min-width: 640px) 50vw, 70vw"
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
                <span className={cn("block text-balance font-display text-lg font-medium leading-tight sm:text-xl", photo ? "text-ivory" : tint.text)}>
                  {c.title}
                </span>
                <span className={cn("mt-1 block text-xs tabular-nums sm:text-sm", photo ? "text-ivory/75" : tint.sub)}>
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
