import { BadgePercent, Clock } from "lucide-react";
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
export function FeeBox({ view, className }: { view: FeeView; className?: string }) {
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
      {view.kind === "fees" && <Fees clinicFee={view.clinicFee} onlineFee={view.onlineFee} />}
    </div>
  );
}

function Fees({ clinicFee, onlineFee }: { clinicFee: number; onlineFee: number }) {
  const saving = clinicFee - onlineFee;
  return (
    <>
      <p className="text-xs font-medium uppercase tracking-[0.22em] text-gold-700">{copy.title}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-forest-950">
          <span className="sr-only">{copy.online}: </span>
          <span className="font-display text-3xl font-semibold">{formatInr(onlineFee)}</span>
          <span aria-hidden className="ml-1.5 text-sm text-ink-soft">{copy.online.toLowerCase()}</span>
        </p>
        {saving > 0 && (
          <>
            <p className="text-sm text-ink-soft">
              <s>{copy.clinicStruck(formatInr(clinicFee))}</s>
            </p>
            <p className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-sm font-medium text-gold-700">
              <BadgePercent aria-hidden strokeWidth={1.75} className="size-4" />
              {copy.save(formatInr(saving))}
            </p>
          </>
        )}
      </div>
    </>
  );
}
