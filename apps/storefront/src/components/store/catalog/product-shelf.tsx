import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { TrackListView } from "@/components/analytics/track-views";
import { cn } from "@/lib/cn";
import { ProductCard, type CardProduct } from "./product-card";


/**
 * A titled row of products for the /shop landing. Phones and tablets scroll it sideways (snapping per
 * card) through every product given; from laptop width it is a single row (4 products, 5 on wide screens),
 * so each shelf stays a glance and "View all" carries the rest.
 */
export function ProductShelf({
  id,
  title,
  blurb,
  products,
  viewAll,
  eyebrow,
  className,
}: {
  id: string;
  title: string;
  blurb?: string;
  products: CardProduct[];
  /** The shelf's full list: its collection page, or the whole catalogue. */
  viewAll?: { href: string; label: string };
  /** Small line above the title, e.g. who chose these. */
  eyebrow?: ReactNode;
  className?: string;
}) {
  if (!products.length) return null;

  return (
    <section aria-labelledby={id} className={className}>
      <div className="flex items-end justify-between gap-6">
        <div className="max-w-2xl">
          {eyebrow}
          <h2 id={id} className="text-2xl font-medium text-forest-950 sm:text-3xl">
            {title}
          </h2>
          {blurb && <p className="mt-2 text-base leading-relaxed text-ink-soft">{blurb}</p>}
        </div>
        {viewAll && (
          <Link
            href={viewAll.href}
            className="group hidden min-h-11 shrink-0 cursor-pointer items-center gap-1.5 text-sm font-semibold text-gold-700 transition-colors hover:text-forest-900 sm:inline-flex"
          >
            {viewAll.label}
            <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
        )}
      </div>

      <TrackListView
        listName={title}
        items={products.map((p, i) => ({ handle: p.handle, title: p.title, priceAmount: p.priceAmount, position: i + 1 }))}
      />
      <ul
        aria-label={title}
        className="-mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:scroll-px-6 [scrollbar-width:none] sm:-mx-6 sm:mt-8 sm:gap-4 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-x-4 lg:gap-y-8 lg:overflow-visible lg:px-0 lg:pb-0 xl:grid-cols-5 xl:gap-x-5 [&::-webkit-scrollbar]:hidden"
      >
        {products.map((p, i) => (
          <li
            key={p.handle}
            className={cn(
              "w-[44vw] max-w-56 shrink-0 snap-start sm:w-[30vw] lg:w-auto lg:max-w-none",
              i >= 4 && "lg:max-xl:hidden",
              i >= 5 && "xl:hidden",
            )}
          >
            <ProductCard product={p} sizes="(min-width: 1280px) 15rem, (min-width: 1024px) 23vw, (min-width: 640px) 30vw, 44vw" />
          </li>
        ))}
      </ul>

      {viewAll && (
        <Link
          href={viewAll.href}
          className="group mt-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-gold-700 transition-colors hover:text-forest-900 sm:hidden"
        >
          {viewAll.label}
          <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
        </Link>
      )}
    </section>
  );
}
