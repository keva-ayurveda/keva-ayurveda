"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Heading row plus a "View all" toggle for the category cards on /shop. From tablet up only the first
 * `initial` cards show (CategoryCards hides the rest until this sets data-expanded), so the products stay
 * close to the top; phones scroll the whole row sideways and need no toggle.
 */
export function CategoryReveal({
  title,
  titleId,
  total,
  initial,
  children,
}: {
  title: string;
  titleId: string;
  total: number;
  initial: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const collapsible = total > initial;

  return (
    <div data-expanded={open} className="group/cats">
      <div className="mb-5 flex items-end justify-between gap-4 sm:mb-6">
        <h2 id={titleId} className="text-2xl font-medium text-forest-950 sm:text-3xl">
          {title}
        </h2>
        {collapsible && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((v) => !v)}
            className="hidden min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-forest-900/15 bg-white/70 px-4 text-[13px] font-semibold text-forest-900 transition-colors duration-300 hover:border-forest-900/35 hover:bg-white sm:inline-flex"
          >
            {open ? "Show fewer" : `View all ${total}`}
            <ChevronDown
              aria-hidden
              className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
              strokeWidth={2}
            />
          </button>
        )}
      </div>
      <div id={listId}>{children}</div>
    </div>
  );
}
