"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useSearchTracked } from "@/lib/journey";

export type DiseaseEntry = { anchor: string; aliases?: string[]; label: string; href: string; intro?: string };
export type DiseaseGroup = { id: string; label?: string; items: DiseaseEntry[] };

/**
 * The body of a disease list page: the intro with a search box beside it, then every disease as a card.
 * The search filters the cards in the browser by disease name or group name; the text stays in this
 * component (never in the URL or an analytics event, since it can describe a health concern).
 * Every card is in the server-rendered HTML, so `<page>#<anchor>` and search engines see the full list.
 */
export function DiseaseList({ title, intro, groups }: { title: string; intro: string; groups: DiseaseGroup[] }) {
  const inputId = useId();
  const [query, setQuery] = useState("");

  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((d) => {
        const text = `${d.label} ${g.label ?? ""}`.toLowerCase();
        return terms.every((t) => text.includes(t));
      }),
    }))
    .filter((g) => g.items.length > 0);
  const total = shown.reduce((n, g) => n + g.items.length, 0);
  useSearchTracked("disease_search_used", query, total);

  return (
    <>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-16">
        <p className="max-w-3xl text-base leading-relaxed text-forest-900/90 sm:text-lg">{intro}</p>
        <div role="search">
          <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-forest-900">
            Find a disease
          </label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-soft" strokeWidth={1.75} />
            <Input
              id={inputId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Arthritis, migraine, psoriasis…"
              autoComplete="off"
              maxLength={100}
              className="h-12 rounded-full border-forest-900/25 bg-white pl-12 pr-5 text-base text-forest-900 placeholder:text-ink-soft focus-visible:border-gold-500 focus-visible:ring-gold-500 md:text-base"
            />
          </div>
          <p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm text-ink-soft">
            {terms.length > 0 ? `${total} ${total === 1 ? "disease" : "diseases"} found` : ""}
          </p>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="mt-7 sm:mt-10 rounded-3xl border border-forest-900/10 bg-white/75 p-8 text-center text-ink-soft">
          No disease matches that search. Try a shorter word, such as “pain” or “skin”.
        </p>
      ) : (
        <div className="mt-8 space-y-7 sm:mt-10 sm:space-y-12">
          {shown.map((g) => (
            <section key={g.id} aria-label={g.label ? undefined : title} aria-labelledby={g.label ? `group-${g.id}` : undefined}>
              {g.label && (
                <h2 id={`group-${g.id}`} className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
                  {g.label}
                </h2>
              )}
              <ul className={g.label ? "mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"}>
                {g.items.map((d) => (
                  <li key={d.anchor} id={d.anchor} className="group/entry flex scroll-mt-28 lg:scroll-mt-36">
                    {/* Old ids for the same card (scroll target only). */}
                    {d.aliases?.map((alias) => <span key={alias} id={alias} aria-hidden className="scroll-mt-28 lg:scroll-mt-36" />)}
                    <Link
                      href={d.href}
                      className="group flex w-full cursor-pointer flex-col rounded-2xl border border-forest-900/10 bg-white/75 p-5 transition-[border-color,box-shadow,background-color] duration-200 hover:border-forest-900/25 hover:bg-white hover:shadow-[0_14px_30px_-18px_rgb(13_31_23/0.45)] group-target/entry:border-gold-500 group-target/entry:bg-white group-target/entry:ring-2 group-target/entry:ring-gold-500/40"
                    >
                      <h3 className="font-display text-lg font-semibold leading-snug text-forest-900">{d.label}</h3>
                      <span className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-soft">{d.intro}</span>
                      <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-gold-700">
                        Read more
                        <span className="sr-only"> about {d.label}</span>
                        <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
