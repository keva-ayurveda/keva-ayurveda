"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { growthBranches, growthTree } from "@/content/spotlight";
import { KIND } from "./kind";
import { TreeDrawing } from "./tree-drawing";

/**
 * The growth tree: the five threads that run through the fifteen years, drawn as one tree whose branches are numbered
 * to the list beside it. The tree grows and comes into leaf as the section scrolls into view (once; reduced motion shows
 * it grown). Dark section, brass details: the page's one dark moment, so the tree is the thing people remember.
 */
export function GrowthTree() {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      // No observer to wait for: show the tree drawn (a DOM write, so no render is queued from the effect).
      el.dataset.shown = "";
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={ref} aria-labelledby="tree-title" data-shown={shown || undefined} className="group relative isolate overflow-clip bg-forest-950 py-10 sm:py-14 text-ivory lg:py-24">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(50rem_30rem_at_20%_20%,rgb(147_218_151/0.14),transparent_60%),radial-gradient(40rem_26rem_at_90%_90%,rgb(201_171_112/0.1),transparent_60%)]" />
      <Container className="grid gap-8 sm:gap-12 lg:grid-cols-12 lg:items-center lg:gap-12">
        <div className="lg:col-span-5">
          <Reveal>
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-brass">
              <span aria-hidden className="h-px w-8 bg-current opacity-60" />
              {growthTree.eyebrow}
            </p>
            <h2 id="tree-title" className="mt-3 text-balance text-4xl text-ivory sm:text-5xl lg:text-6xl">{growthTree.title}</h2>
            <p className="mt-3 font-display text-lg tracking-[0.14em] text-brass">{growthTree.span}</p>
            <p className="mt-4 max-w-md leading-relaxed text-ivory/70">{growthTree.lead}</p>
          </Reveal>
          <TreeDrawing className="mx-auto mt-8 w-full max-w-md lg:mx-0 lg:max-w-lg" />
        </div>

        <ol className="divide-y divide-ivory/10 border-y border-ivory/10 lg:col-span-7">
          {growthBranches.map((b, i) => {
            const BranchIcon = KIND[b.kind].icon;
            return (
              <li key={b.id} className="py-6 sm:py-7">
                <Reveal delay={i * 70}>
                  <div className="grid gap-4 sm:grid-cols-[3rem_1fr] sm:gap-6">
                    <span className="relative grid size-12 place-items-center rounded-full border border-brass/40 text-brass">
                      <BranchIcon aria-hidden className="size-5" strokeWidth={1.5} />
                      <span aria-hidden className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-brass font-display text-[11px] font-semibold text-forest-950">{i + 1}</span>
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <h3 className="text-xl text-ivory sm:text-2xl">
                          <span className="sr-only">Branch {i + 1}: </span>
                          {b.title}
                        </h3>
                        <p className="font-display text-sm tracking-[0.12em] text-brass tabular-nums">{b.years}</p>
                      </div>
                      <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-ivory/70">{b.text}</p>
                      {b.stops && (
                        <ol className="mt-4 flex flex-wrap items-center gap-y-2 text-sm text-ivory/90" aria-label="Centres, in the order they opened">
                          {b.stops.map((s, j) => (
                            <li key={s} className="flex items-center">
                              {j > 0 && <ChevronRight aria-hidden className="mx-1 size-3.5 text-brass/70" />}
                              <span className="rounded-full border border-ivory/15 px-2.5 py-0.5">{s}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </div>
                </Reveal>
              </li>
            );
          })}
        </ol>
      </Container>
    </section>
  );
}
