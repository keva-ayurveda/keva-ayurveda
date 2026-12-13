import type { YogaPriceFrom } from "@store/storefront-kit";
import { formatYogaPrice } from "@/lib/yoga-format";
import { cn } from "@/lib/cn";

/** "From ₹1,999/month". Renders nothing without a price (a course that is coming soon). The amount comes from the API. */
export function PriceTag({ price, className }: { price: YogaPriceFrom | null; className?: string }) {
  if (!price) return null;
  return (
    <p className={cn("text-sm text-ink-soft", className)}>
      From <span className="font-display text-lg font-semibold text-forest-900">{formatYogaPrice(price.amount, price.accessDays)}</span>
    </p>
  );
}
