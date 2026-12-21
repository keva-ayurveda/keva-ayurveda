"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import type { HealingStoryGroup } from "@/content/testimonials";
import { StoryList } from "./story-list";

const pill = "inline-flex min-h-9 cursor-pointer items-center whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors duration-200";
const pillOn = "border-sage bg-sage text-forest-950";
const pillOff = "border-forest-900/20 bg-white/60 text-forest-900 hover:border-forest-900";

/**
 * The speciality pills and the accordion they filter. "All" lists every speciality as a full-width row; a
 * speciality's pill leaves only its row on the page, opened. Rows open and close on their own (opening one
 * does not close another), so what you were reading stays where it is. Every row is in the page's HTML
 * whatever the pill: the others are only hidden. The page always arrives on "All" with every row closed.
 */
export function StoriesBrowser({ groups }: { groups: HealingStoryGroup[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLDetailsElement>());
  /** Counts visits; a new one resets each list to its first five stories. */
  const [visit, setVisit] = useState(0);

  const select = (slug: string | null) => {
    setSelected(slug);
    // a chosen speciality is shown opened; <details> keeps its own open state otherwise
    if (slug) rows.current.get(slug)?.setAttribute("open", "");
  };

  /*
   * Every visit starts the same: "All" selected and every row closed. A browser coming back to the page
   * (Back button, restored tab) can bring the earlier state with it, so it is cleared whenever the page is shown.
   */
  useEffect(() => {
    const reset = () => {
      rows.current.forEach((row) => row.removeAttribute("open"));
      setSelected(null);
      setVisit((n) => n + 1);
    };
    reset();
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <>
      <nav aria-label="Healing stories by speciality">
        <ul className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <li className="shrink-0">
            <button type="button" onClick={() => select(null)} aria-pressed={selected === null} className={cn(pill, selected === null ? pillOn : pillOff)}>
              All
            </button>
          </li>
          {groups.map((g) => (
            <li key={g.slug} className="shrink-0">
              <button type="button" onClick={() => select(g.slug)} aria-pressed={selected === g.slug} className={cn(pill, selected === g.slug ? pillOn : pillOff)}>
                {g.title}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-6 border-t border-forest-900/15 sm:mt-8">
        {groups.map((g) => (
          <details
            key={g.slug}
            id={g.slug}
            ref={(el) => {
              if (el) rows.current.set(g.slug, el);
              else rows.current.delete(g.slug);
            }}
            hidden={selected !== null && selected !== g.slug}
            // an open row ends with its links, not a line
            className="faq-item group scroll-mt-24 border-b border-forest-900/15 open:border-b-transparent"
          >
            <summary className="flex min-h-16 cursor-pointer select-none list-none items-center gap-4 py-4 sm:py-5 [&::-webkit-details-marker]:hidden">
              <h2 className="flex-1 font-display text-xl font-semibold text-forest-900 sm:text-2xl">{g.title}</h2>
              <span className="shrink-0 text-sm text-ink-soft">
                {g.stories.length} {g.stories.length === 1 ? "story" : "stories"}
              </span>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sage-100 text-forest-900 transition-colors duration-300 group-open:bg-forest-900 group-open:text-ivory">
                {/* points down while closed, up while open */}
                <ChevronDown aria-hidden className="size-5 transition-transform duration-300 group-open:rotate-180" />
              </span>
            </summary>
            <div className="pb-5 sm:pb-6">
              <StoryList
                key={visit}
                stories={g.stories}
                label={g.title}
                after={
                  g.href && (
                    <Link href={g.href} className="group/link inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-forest-900 underline-offset-4 hover:underline">
                      About {g.title} at Keva Ayurveda
                      <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover/link:translate-x-0.5" />
                    </Link>
                  )
                }
              />
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
