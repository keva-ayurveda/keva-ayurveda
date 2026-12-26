import { CalendarCheck } from "lucide-react";
import { CtaLink } from "@/components/ui/cta-link";
import { consultationCopy } from "@/content/consultation";
import { bookingHref } from "@/content/site";
import { cn } from "@/lib/cn";

/**
 * Stands where the old inline enquiry form stood: one line about the booking page and a button to it.
 * Client module, see CONSULTATION.md.
 * - glass: frosted card over a banner photo
 * - solid: light card on the page background
 * `from` names the page area, for the page's "form opened" analytics event.
 */
export function BookConsultationCard({ variant, from, className }: { variant: "glass" | "solid"; from: string; className?: string }) {
  const glass = variant === "glass";
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl p-6 font-sans",
        glass
          ? "border border-white/40 bg-forest-950/35 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.55),0_24px_60px_-16px_rgb(0_0_0/0.55)] backdrop-blur-xl backdrop-saturate-150"
          : "border border-forest-900/10 bg-ivory/95 text-forest-900 shadow-lift",
        className,
      )}
    >
      <span className={cn("grid size-11 place-items-center rounded-full", glass ? "bg-white/15 text-white" : "bg-sage text-forest-950")}>
        <CalendarCheck aria-hidden className="size-5" />
      </span>
      <p className={cn("mt-4 text-[0.9375rem] leading-relaxed", glass ? "text-white/90" : "text-ink-soft")}>{consultationCopy.intro}</p>
      <CtaLink href={`${bookingHref}?from=${from}`} className="mt-5 w-full">
        Book your consultation
      </CtaLink>
    </div>
  );
}
