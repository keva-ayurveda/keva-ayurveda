import Image from "next/image";
import Link from "next/link";
import { FileText, Star } from "lucide-react";
import type { ShopProduct } from "@/lib/catalog";
import { cn } from "@/lib/cn";
import { MediaPlaceholder } from "./media-placeholder";
import { Price } from "./price";
import { QuickAddButton } from "./quick-add-button";

/** Fields a card needs; ShopProduct satisfies it. */
export type CardProduct = Pick<
  ShopProduct,
  | "handle"
  | "title"
  | "priceAmount"
  | "compareAtAmount"
  | "imageUrl"
  | "onSale"
  | "rxRequired"
  | "ratingAverage"
  | "ratingCount"
  | "variants"
  | "inStock"
>;

/**
 * One product in a grid. The title link is stretched over the whole card, so the card is one tab stop
 * with the product name as its accessible name (focus ring drawn on the card), plus the cart button,
 * which sits above the link as its own target.
 */
export function ProductCard({
  product,
  sizes = "(min-width: 1280px) 22rem, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 50vw",
  headingLevel: Heading = "h3",
  compact = false,
  className,
}: {
  product: CardProduct;
  sizes?: string;
  headingLevel?: "h2" | "h3";
  compact?: boolean;
  className?: string;
}) {
  const href = `/products/${product.handle}`;
  const rated = (product.ratingCount ?? 0) > 0;
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-forest-900/10 bg-white/75 shadow-soft transition-[translate,box-shadow,border-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "hover:-translate-y-1 hover:border-sage/60 hover:shadow-lift motion-reduce:hover:translate-y-0",
        "has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:outline-offset-4 has-[[data-card-link]:focus-visible]:outline-gold-500",
        className,
      )}
    >
      <div className="relative aspect-square overflow-hidden">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt=""
            fill
            sizes={sizes}
            className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
          />
        ) : (
          <MediaPlaceholder title={product.title} className="transition-transform duration-700 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100" />
        )}
        {(product.onSale || product.rxRequired) && (
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            {product.onSale && (
              <span className="rounded-full bg-gold-700 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white shadow-soft">
                Sale
              </span>
            )}
            {product.rxRequired && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-forest-900 shadow-soft backdrop-blur">
                <FileText aria-hidden className="size-3" strokeWidth={2} />
                Rx<span className="sr-only">: prescription may be required</span>
              </span>
            )}
          </div>
        )}
      </div>

      <div className={cn("flex flex-1 flex-col", compact ? "gap-1.5 p-3.5 sm:p-4" : "gap-2 p-4 sm:p-5")}>
        <Heading
          className={cn(
            "line-clamp-2 font-display font-semibold leading-snug tracking-tight text-forest-900",
            compact ? "text-sm sm:text-base" : "text-base sm:text-lg",
          )}
        >
          <Link href={href} data-card-link className="outline-none after:absolute after:inset-0 after:z-10 after:content-['']">
            {product.title}
          </Link>
        </Heading>
        {rated && !compact && (
          <p className="flex items-center gap-1 text-xs text-ink-soft">
            <Star aria-hidden className="size-3.5 fill-gold-500 text-gold-500" />
            <span>
              {product.ratingAverage?.toFixed(1)}
              <span className="sr-only"> out of 5,</span> ({product.ratingCount}
              <span className="sr-only"> reviews</span>)
            </span>
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-3 pt-1">
          <Price amount={product.priceAmount} compareAt={product.compareAtAmount} size={compact ? "sm" : "md"} showSaving={!compact} />
          <QuickAddButton
            title={product.title}
            variants={product.variants}
            inStock={product.inStock}
          />
        </div>
      </div>
    </article>
  );
}
