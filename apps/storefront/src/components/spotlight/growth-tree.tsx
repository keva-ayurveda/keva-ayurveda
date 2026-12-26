"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { growthBranches, growthTree } from "@/content/spotlight";
import { KIND } from "./kind";

/**
 * The growth tree: the five threads that run through the fifteen years, drawn as one tree whose branches are numbered
 * to the list beside it. The lines draw themselves as the section scrolls into view (once; reduced motion shows them
 * drawn). Dark section, brass lines: the page's one dark moment, so the tree is the thing people remember.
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
    <section ref={ref} aria-labelledby="tree-title" data-shown={shown || undefined} className="group relative isolate overflow-clip bg-forest-950 py-14 text-ivory lg:py-24">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(50rem_30rem_at_20%_20%,rgb(147_218_151/0.14),transparent_60%),radial-gradient(40rem_26rem_at_90%_90%,rgb(201_171_112/0.1),transparent_60%)]" />
      <Container className="grid gap-12 lg:grid-cols-12 lg:items-center lg:gap-12">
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
          <TreeDrawing className="mt-8 w-full max-w-sm" />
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
                      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ivory/70">{b.text}</p>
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

/** Trunk, roots and five numbered branches, each path drawing in when the section's `data-shown` is set. */
function TreeDrawing({ className }: { className?: string }) {
  // Each branch leaves the trunk a little higher than the last and ends in a numbered leaf.
  const branches = [
    { d: "M180 330 C 140 322, 110 300, 72 268", end: [66, 262] },
    { d: "M180 292 C 222 282, 252 262, 290 234", end: [296, 228] },
    { d: "M180 246 C 150 232, 122 210, 98 172", end: [92, 164] },
    { d: "M180 200 C 212 186, 240 162, 258 126", end: [262, 118] },
    { d: "M180 154 C 177 124, 172 94, 162 62", end: [158, 52] },
  ] as const;
  const line = "fill-none stroke-brass [stroke-dasharray:1] [stroke-dashoffset:1] transition-[stroke-dashoffset] duration-[1400ms] ease-out group-data-[shown]:[stroke-dashoffset:0] motion-reduce:transition-none";
  const leaf = "opacity-0 transition-opacity duration-700 group-data-[shown]:opacity-100 motion-reduce:transition-none";
  return (
    <svg viewBox="0 0 360 440" aria-hidden className={cn("overflow-visible", className)}>
      {/* roots */}
      <path d="M180 400 C 170 414, 150 420, 126 426" pathLength={1} strokeWidth={1.4} className={cn(line, "stroke-brass/60")} style={{ transitionDelay: "0ms" }} />
      <path d="M180 400 C 190 414, 210 420, 236 428" pathLength={1} strokeWidth={1.4} className={cn(line, "stroke-brass/60")} style={{ transitionDelay: "0ms" }} />
      <path d="M180 400 C 178 410, 176 420, 180 436" pathLength={1} strokeWidth={1.4} className={cn(line, "stroke-brass/60")} style={{ transitionDelay: "0ms" }} />
      {/* trunk */}
      <path d="M180 400 C 176 340, 184 300, 180 240 C 178 200, 182 160, 180 120" pathLength={1} strokeWidth={3} strokeLinecap="round" className={line} style={{ transitionDelay: "150ms" }} />
      {/* branches */}
      {branches.map((b, i) => (
        <g key={b.d}>
          <path d={b.d} pathLength={1} strokeWidth={2.2} strokeLinecap="round" className={line} style={{ transitionDelay: `${500 + i * 180}ms` }} />
          <g className={leaf} style={{ transitionDelay: `${1300 + i * 180}ms` }}>
            <circle cx={b.end[0]} cy={b.end[1]} r={13} className="fill-forest-950 stroke-brass" strokeWidth={1.4} />
            <text x={b.end[0]} y={b.end[1] + 4.5} textAnchor="middle" className="fill-brass font-display text-[13px] font-semibold">
              {i + 1}
            </text>
          </g>
        </g>
      ))}
      {/* the crown: a few sage leaves at the top of the trunk */}
      <g className={leaf} style={{ transitionDelay: "1900ms" }}>
        <ellipse cx={168} cy={112} rx={9} ry={4.5} transform="rotate(-35 168 112)" className="fill-sage/80" />
        <ellipse cx={192} cy={110} rx={9} ry={4.5} transform="rotate(35 192 110)" className="fill-sage/80" />
        <ellipse cx={180} cy={100} rx={4.5} ry={10} className="fill-sage" />
      </g>
      {/* the ground */}
      <line x1={110} y1={400} x2={250} y2={400} className="stroke-ivory/15" strokeWidth={1} />
      <text x={180} y={70 - 40} textAnchor="middle" className="fill-ivory/50 font-display text-[12px] tracking-[0.2em]">2026</text>
      <text x={180} y={426 - 2} textAnchor="middle" className="fill-ivory/50 font-display text-[12px] tracking-[0.2em]" transform="translate(0,14)">2011</text>
    </svg>
  );
}
