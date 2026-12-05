import { Check } from "lucide-react";
import type { TrackingResult } from "@store/storefront-kit";
import { cn } from "@/lib/cn";
import { formatWhen, timeline } from "./order-status";

/**
 * Placed → Confirmed → Shipped → Out for delivery → Delivered. Vertical on phones, horizontal from
 * md up. Returns null for orders off the happy path (the caller explains those in words).
 */
export function OrderTimeline({ order }: { order: TrackingResult }) {
  const steps = timeline(order);
  if (!steps) return null;
  return (
    <ol className="grid gap-0 md:grid-cols-5" aria-label="Order progress">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <li
            key={s.key}
            aria-current={s.current ? "step" : undefined}
            className="relative flex gap-4 pb-6 last:pb-0 md:flex-col md:items-center md:gap-3 md:pb-0 md:text-center"
          >
            {!last && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-7 bottom-1 left-[13px] w-0.5 rounded-full md:top-[13px] md:bottom-auto md:left-[calc(50%+18px)] md:h-0.5 md:w-[calc(100%-36px)]",
                  steps[i + 1]?.done ? "bg-gold-700" : "bg-forest-900/15",
                )}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
                s.done ? "border-gold-700 bg-gold-700 text-ivory" : "border-forest-900/20 bg-ivory",
                s.current && "ring-4 ring-sage/60",
              )}
            >
              {s.done && <Check className="size-4" strokeWidth={2.5} />}
            </span>
            <span className="pt-0.5 md:pt-0">
              <span className={cn("block text-sm font-medium", s.done ? "text-forest-950" : "text-ink-soft")}>
                {s.label}
                <span className="sr-only">{s.done ? (s.current ? ", current step" : ", done") : ", not yet"}</span>
              </span>
              {s.at && <span className="mt-0.5 block text-xs text-ink-soft">{formatWhen(s.at)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
