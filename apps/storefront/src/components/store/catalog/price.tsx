import { cn } from "@/lib/cn";
import { priceView } from "@/lib/catalog-view";

/**
 * Selling price, MRP struck through and the saving. Screen readers get one sentence instead of
 * three fragments ("₹949 ₹1,299 Save…").
 */
export function Price({
  amount,
  compareAt,
  size = "md",
  showSaving = true,
  className,
}: {
  amount: number;
  compareAt?: number | null;
  size?: "sm" | "md" | "lg";
  showSaving?: boolean;
  className?: string;
}) {
  const v = priceView(amount, compareAt);
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2.5 gap-y-1", className)}>
      <span className="sr-only">{v.label}</span>
      <span
        aria-hidden
        className={cn(
          "font-display font-semibold tabular-nums tracking-tight text-forest-950",
          size === "sm" && "text-base",
          size === "md" && "text-lg sm:text-xl",
          size === "lg" && "text-3xl sm:text-4xl",
        )}
      >
        {v.price}
      </span>
      {v.mrp && (
        <span aria-hidden className={cn("tabular-nums text-ink-soft", size === "lg" ? "text-base" : size === "sm" ? "text-xs" : "text-sm")}>
          MRP <s className="decoration-forest-900/50">{v.mrp}</s>
        </span>
      )}
      {showSaving && v.saving && (
        <span
          aria-hidden
          className={cn(
            "rounded-full bg-sage-100 px-2.5 py-0.5 font-semibold text-gold-700",
            size === "lg" ? "text-sm" : "text-xs",
          )}
        >
          {v.saving}
        </span>
      )}
    </p>
  );
}
