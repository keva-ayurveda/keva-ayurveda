"use client";

import { useEffect } from "react";

/**
 * The letter index on the right of the Home Remedies page. A letter opens its drop-down (a <details>) and scrolls to
 * it; an address with #letter-x opens that letter on arrival. Without JavaScript the links still jump to the letter.
 */
export function LetterIndex({ label, letters }: { label: string; letters: string[] }) {
  useEffect(() => {
    const openFromHash = () => {
      const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (el instanceof HTMLDetailsElement && !el.open) el.open = true;
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  return (
    <nav aria-label={label} className="lg:sticky lg:top-28">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{label}</p>
      <ul className="mt-3 flex flex-wrap gap-2 lg:grid lg:grid-cols-2">
        {letters.map((letter) => {
          const id = `letter-${letter.toLowerCase()}`;
          return (
            <li key={letter}>
              <a
                href={`#${id}`}
                onClick={() => {
                  const el = document.getElementById(id);
                  if (el instanceof HTMLDetailsElement) el.open = true;
                }}
                className="inline-flex size-11 items-center justify-center rounded-full border border-forest-900/15 bg-white/75 font-display text-lg font-semibold text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
              >
                {letter}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
