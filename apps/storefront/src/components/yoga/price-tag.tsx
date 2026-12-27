import { formatYogaPrice } from "@/lib/yoga-format";
import { cn } from "@/lib/cn";

/** "₹1,999 / month". Renders nothing without a price (a course that is coming soon). The amount comes from the API. */
export function PriceTag({ price, className }: { price: number | null; className?: string }) {
  if (!price) return null;
  return (
    <p className={cn("font-display text-lg font-semibold text-forest-900", className)}>{formatYogaPrice(price)}
      <span className="text-sm font-normal text-ink-soft"> / month</span>
    </p>
  );
}
