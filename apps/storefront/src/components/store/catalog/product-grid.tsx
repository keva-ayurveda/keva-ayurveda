import type { ReactNode } from "react";
import { Sprout } from "lucide-react";
import { cn } from "@/lib/cn";
import { ProductCard, type CardProduct } from "./product-card";
import { TrackListView } from "@/components/analytics/track-views";

/** Two columns on phones, three on tablets, four on desktops. */
const GRID = "grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4 xl:gap-6";

export function ProductGrid({
  products,
  label,
  empty,
  className,
}: {
  products: CardProduct[];
  /** Accessible name for the list, e.g. "Products in Featured". */
  label: string;
  /** Shown instead of the grid when there is nothing to list. */
  empty?: ReactNode;
  className?: string;
}) {
  if (!products.length) return <>{empty ?? <EmptyState />}</>;
  return (
    <>
      <TrackListView
        listName={label}
        items={products.map((p, i) => ({ handle: p.handle, title: p.title, priceAmount: p.priceAmount, position: i + 1 }))}
      />
      <ul aria-label={label} className={cn(GRID, className)}>
        {products.map((p) => (
          <li key={p.handle}>
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function EmptyState({
  title = "Nothing here just yet",
  children = "Our doctors are still stocking these shelves. Please check back soon.",
  action,
}: {
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-[2rem] border border-dashed border-forest-900/20 bg-white/50 px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-sage-100 text-forest-900">
        <Sprout aria-hidden className="size-6" strokeWidth={1.5} />
      </span>
      <h2 className="mt-5 font-display text-2xl font-semibold text-forest-900">{title}</h2>
      <p className="mt-2 text-base leading-relaxed text-ink-soft">{children}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** Placeholder grid for loading states; same footprint as the real cards, so nothing jumps. */
export function ProductGridSkeleton({ count = 8, className }: { count?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading products" className={cn(GRID, className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden className="overflow-hidden rounded-[1.75rem] border border-forest-900/10 bg-white/60">
          <div className="aspect-square animate-pulse bg-gradient-to-br from-cream to-sage-100/70 motion-reduce:animate-none" />
          <div className="space-y-3 p-4 sm:p-5">
            <div className="h-4 w-4/5 animate-pulse rounded-full bg-forest-900/10 motion-reduce:animate-none" />
            <div className="h-4 w-2/5 animate-pulse rounded-full bg-forest-900/10 motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}
