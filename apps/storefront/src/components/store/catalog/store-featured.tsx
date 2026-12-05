import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Stagger, StaggerItem } from "@/components/ui/reveal";
import { getFeaturedShopProducts } from "@/lib/catalog";
import { ProductCard } from "./product-card";

/**
 * The home page store teaser's right-hand side once the shop is live: real featured products instead
 * of category tiles. Cached (lib/catalog), so it is part of the home page's prerendered shell.
 */
export async function StoreFeatured() {
  const products = await getFeaturedShopProducts(4);
  if (!products.length) return null;
  return (
    <div>
      <Stagger as="ul" gap={0.08} delay={0.2} className="grid grid-cols-2 gap-3 sm:gap-4">
        {products.map((p) => (
          <StaggerItem as="li" key={p.handle}>
            <ProductCard product={p} compact sizes="(min-width: 1024px) 16rem, 45vw" />
          </StaggerItem>
        ))}
      </Stagger>
      <Link
        href="/shop"
        className="group mt-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold uppercase tracking-[0.16em] text-gold-700 hover:text-forest-900"
      >
        View all products
        <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
      </Link>
    </div>
  );
}
