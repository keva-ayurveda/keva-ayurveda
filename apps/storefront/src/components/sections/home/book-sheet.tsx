import Link from "next/link";
import { CalendarCheck, ChevronRight } from "lucide-react";
import { bookingHref } from "@/content/site";

/**
 * Mobile / tablet booking: a compact action row under the hero, linking to the Book your consultation page.
 */
export function BookSheet() {
  return (
    <div className="flex gap-2.5">
      <Link
        href={`${bookingHref}?from=hero`}
        className="group flex min-h-12 flex-1 cursor-pointer items-center gap-3 rounded-2xl bg-sage px-4 text-left text-forest-950 shadow-soft transition-colors hover:bg-mint"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ivory text-forest-900">
          <CalendarCheck aria-hidden className="size-4" />
        </span>
        <span className="flex-1 text-sm font-semibold leading-tight">Book your consultation</span>
        <ChevronRight aria-hidden className="size-4 text-forest-900/70 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}
