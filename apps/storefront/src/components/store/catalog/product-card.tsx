import Image from "next/image";
import Link from "next/link";
import { FileText, Star } from "lucide-react";
import type { ShopProduct } from "@/lib/catalog";
import { cn } from "@/lib/cn";
import { MediaPlaceholder } from "./media-placeholder";
import { Price } from "./price";
import { QuickAddButton } from "./quick-add-button";
import { WishlistButton } from "@/components/store/wishlist/wishlist-button";

/** Fields a card needs; ShopProduct satisfies it. */
export type CardProduct = Pick<
  ShopProduct,
  | "id"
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

/** Whole-number discount off MRP, or null when there is none worth showing. */
function percentOff(price: number, compareAt: number | null | undefined) {
  if (!compareAt || compareAt <= price) return null;
  const pct = Math.round(((compareAt - price) / compareAt) * 100);
  return pct >= 1 ? pct : null;
}

/**
 * One product in a grid: a clean photo tile with the details set on the page below it (no boxed card).
 * The title link is stretched over the whole card, so the card is one tab stop with the product name as
 * its accessible name (focus ring drawn on the photo), plus the wishlist heart and the cart button, which
 * sit above the link as their own targets.
 */
export function ProductCard({
  product,
  sizes = "(min-width: 1280px) 15rem, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 50vw",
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
  const off = product.onSale ? percentOff(product.priceAmount, product.compareAtAmount) : null;
  const options = product.variants.length;
  const soldOut = !product.inStock || options === 0;

  return (
    <article className={cn("group relative flex h-full flex-col", className)}>
      <div
        className={cn(
          "relative aspect-square overflow-hidden bg-[#fbfcf8] ring-1 ring-forest-900/[0.06]",
          "transition-shadow duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:shadow-[0_18px_36px_-22px_rgb(13_31_23/0.35)]",
          "group-has-[[data-card-link]:focus-visible]:outline-2 group-has-[[data-card-link]:focus-visible]:outline-offset-4 group-has-[[data-card-link]:focus-visible]:outline-gold-500",
        )}
      >
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt=""
            fill
            sizes={sizes}
            className={cn(
              "object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.035] motion-reduce:group-hover:scale-100",
              soldOut && "opacity-60 grayscale-[35%]",
            )}
          />
        ) : (
          <MediaPlaceholder title={product.title} />
        )}

        {(off || product.rxRequired || soldOut) && (
          <div className="absolute left-2 right-14 top-2 flex flex-wrap items-start gap-1">
            {soldOut ? (
              <span className="rounded-full bg-white/95 px-2 py-0.5 text-[10.5px] font-semibold text-ink-soft shadow-[0_1px_2px_rgb(13_31_23/0.08)]">
                Sold out
              </span>
            ) : off ? (
              <span className="rounded-full bg-forest-900 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-ivory">
                Save {off}%
              </span>
            ) : null}
            {product.rxRequired && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10.5px] font-semibold text-forest-900 shadow-[0_1px_2px_rgb(13_31_23/0.08)]">
                <FileText aria-hidden className="size-3" strokeWidth={2} />
                Rx<span className="sr-only">: prescription may be required</span>
              </span>
            )}
          </div>
        )}
      </div>
      {product.id && <WishlistButton productId={product.id} title={product.title} className="absolute right-2 top-2" />}

      <div className={cn("flex flex-1 flex-col", compact ? "pt-2.5" : "pt-3")}>
        <Heading
          className={cn(
            "line-clamp-2 font-sans font-medium leading-snug tracking-normal text-forest-950",
            compact ? "text-[13px]" : "text-sm",
          )}
        >
          <Link href={href} data-card-link className="outline-none after:absolute after:inset-0 after:z-10 after:content-['']">
            {product.title}
          </Link>
        </Heading>

        {!compact && (rated || options > 1) && (
          <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-ink-soft">
            {rated && (
              <span className="inline-flex items-center gap-1">
                <Star aria-hidden className="size-3.5 fill-gold-500 text-gold-500" />
                <span className="font-medium text-forest-900">{product.ratingAverage?.toFixed(1)}</span>
                <span className="sr-only"> out of 5,</span>
                <span>
                  ({product.ratingCount}
                  <span className="sr-only"> reviews</span>)
                </span>
              </span>
            )}
            {rated && options > 1 && <span aria-hidden className="size-1 rounded-full bg-forest-900/25" />}
            {options > 1 && <span>{options} options</span>}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <Price amount={product.priceAmount} compareAt={product.compareAtAmount} size="sm" showSaving={false} />
          <QuickAddButton title={product.title} href={href} variants={product.variants} inStock={product.inStock} />
        </div>
      </div>
    </article>
  );
}
