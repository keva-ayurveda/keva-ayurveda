import { BadgePercent, Clock } from "lucide-react";
import { consultationCopy } from "@/content/consultation";
import { formatInr } from "@/components/store/cart/money";
import { cn } from "@/lib/cn";

const copy = consultationCopy.fee;

export type FeeView =
  | { kind: "loading" }
  | { kind: "none"; online: boolean }
  | { kind: "fees"; clinicFee: number; onlineFee: number };

/**
 * The fee box above the buttons. It keeps one minimum height in every state (loading, fees, no payment), sized
 * for the fees layout at 360 px, so the buttons below do not jump when the config answer arrives. Amounts are
 * paise from the API.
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
      {view.kind === "none" && (
        <>
          <p className="font-medium text-forest-900">{copy.noPaymentTitle}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {view.online ? copy.noPaymentOnline : copy.noPaymentClinic}
          </p>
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
