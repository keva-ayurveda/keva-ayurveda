"use client";

import Link, { useLinkStatus } from "next/link";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export interface Chip {
  label: string;
  href: string;
  active: boolean;
  count?: number;
}

/** Shows a small spinner on the chip that was just pressed until its page arrives. */
function Pending({ active }: { active: boolean }) {
  const { pending } = useLinkStatus();
  if (pending) return <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />;
  return active ? <Check aria-hidden className="size-3.5" strokeWidth={2.4} /> : null;
}

/**
 * Collection filters as plain links (they work without JavaScript and can be shared). Scrolls
 * sideways on phones instead of wrapping into a tall block.
 */
export function FilterChips({ chips, label }: { chips: Chip[]; label: string }) {
  return (
    <nav aria-label={label} className="-mx-4 sm:mx-0">
      <ul className="scrollbar-none flex gap-2 overflow-x-auto px-4 py-1 sm:flex-wrap sm:overflow-visible sm:px-0">
        {chips.map((c) => (
          <li key={c.href} className="shrink-0">
            <Link
              href={c.href}
              prefetch
              scroll={false}
              aria-current={c.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-200",
                c.active
                  ? "border-forest-900 bg-forest-900 text-ivory"
                  : "border-forest-900/15 bg-white/70 text-forest-900 hover:border-sage hover:bg-sage-100",
              )}
            >
              <Pending active={c.active} />
              {c.label}
              {typeof c.count === "number" && (
                <span className={cn("tabular-nums", c.active ? "text-ivory/75" : "text-ink-soft")}>
                  <span className="sr-only">(</span>
                  {c.count}
                  <span className="sr-only"> products)</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
