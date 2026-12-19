import { Clock } from "lucide-react";
import { consultationCopy } from "@/content/consultation";
import { formatInr } from "@/components/store/cart/money";
import { cn } from "@/lib/cn";
import type { FeeView } from "@/lib/consultation";

const copy = consultationCopy.fee;

/**
 * The fee box above the buttons (what it shows is decided by `feeViewFor`). Its minimum height, sized for the fees
 * layout at 360 px, is held while `config` loads, so the buttons do not jump when fees arrive. Once an order exists
 * it shows that order's amount only. Amounts are paise from the API.
 */
export function FeeBox({ view, className }: { view: Exclude<FeeView, { kind: "fees" }>; className?: string }) {
  return (
    <div
      className={cn(
        "flex min-h-[9.5rem] flex-col sm:min-h-[6.5rem] justify-center rounded-2xl border border-forest-900/10 bg-sage-100/50 px-5 py-4",
        className,
      )}
    >
      {view.kind === "loading" && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Clock aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
          {copy.loading}
        </p>
      )}
      {view.kind === "order" && (
        <>
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-gold-700">{copy.orderTitle}</p>
          <p className="mt-2 font-display text-3xl font-semibold text-forest-950">{formatInr(view.amount)}</p>
        </>
      )}
    </div>
  );
}
