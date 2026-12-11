"use client";

import { cn } from "@/lib/cn";

/**
 * The list of treatments on the page. A click glides to the card instead of jumping (at once when the
 * visitor prefers reduced motion) and puts `#id` in the address bar, so the link can still be copied.
 * Without JavaScript these are ordinary anchor links.
 */
export function JumpLinks({ items, className }: { items: { id: string; name: string }[]; className?: string }) {
  function go(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
    // leave new-tab / modified clicks to the browser
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    // phones: fold the list away first, so the page has its final height before scrolling
    e.currentTarget.closest("details")?.removeAttribute("open");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      history.replaceState(null, "", `#${id}`);
    });
  }

  return (
    <ul className={cn("space-y-0.5", className)}>
      {items.map((t) => (
        <li key={t.id}>
          <a
            href={`#${t.id}`}
            onClick={(e) => go(e, t.id)}
            className="flex min-h-11 items-center rounded-xl px-3 text-sm leading-snug text-ink-soft transition-colors duration-200 hover:bg-sage/30 hover:text-forest-900 lg:min-h-9"
          >
            {t.name}
          </a>
        </li>
      ))}
    </ul>
  );
}
