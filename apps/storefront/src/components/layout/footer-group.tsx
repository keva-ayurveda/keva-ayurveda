"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * One titled group of the footer. Phones: a tap-to-open row, closed at first, so the footer stays about one screen
 * tall. From sm up: a plain heading with its content always showing. The content is in the page either way, so
 * search engines read every link.
 */
export function FooterGroup({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={cn("max-sm:border-b max-sm:border-ivory/10", className)}>
      <h3 className="text-sm font-medium text-sage">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between text-left text-base text-ivory sm:hidden"
        >
          {title}
          <ChevronDown aria-hidden className={cn("size-4 text-sage transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        <span className="max-sm:hidden">{title}</span>
      </h3>
      <div id={id} className={cn("max-sm:pb-5", !open && "max-sm:hidden")}>
        {children}
      </div>
    </div>
  );
}
