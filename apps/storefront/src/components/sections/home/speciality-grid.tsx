"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { Stagger, StaggerItem } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { specialities } from "@/content/home";

/** How many cards phones show before "Show more". */
const FIRST = 6;

/**
 * The speciality cards. On phones only the first six cards show, with a "Show more" button that reveals the
 * rest and then turns into "Show less". From `sm` up everything is always shown.
 */
export function SpecialityGrid() {
  const [all, setAll] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Collapsing removes six cards above the button; keep the button where it was on screen so the page
  // doesn't jump the reader far past the section.
  const toggle = () => {
    const before = toggleRef.current?.getBoundingClientRect().top ?? 0;
    flushSync(() => setAll((v) => !v));
    if (!all) return;
    const after = toggleRef.current?.getBoundingClientRect().top ?? 0;
    window.scrollBy({ top: after - before, behavior: "instant" });
  };
  return (
    <>
      <Stagger as="ul" gap={0.05} className="mt-6 grid grid-cols-2 gap-3 sm:mt-12 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {specialities.map((s, i) => (
          <StaggerItem as="li" key={s.href} y={20} className={cn(i >= FIRST && !all && "max-sm:hidden")}>
            <Link
              href={s.href}
              className="group relative isolate block aspect-[4/3] cursor-pointer overflow-hidden rounded-md bg-forest-900 shadow-soft transition-[translate,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-lift focus-visible:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest-900 lg:aspect-[16/9]"
            >
              {/* the photos keep their subject in the upper half, so the picture is anchored to the top and the title sits over the empty tabletop */}
              <Image
                src={s.image}
                alt=""
                fill
                sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
                className="-z-20 object-cover object-top transition-transform duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
              />
              <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-forest-950/95 via-forest-950/40 via-35% to-transparent" />
              <span className="absolute inset-x-0 bottom-0 flex flex-col p-3.5 text-white sm:p-4">
                <span className="text-balance text-[15px] font-semibold leading-tight text-white [text-shadow:0_1px_6px_rgb(0_0_0/0.5)] sm:text-lg">{s.title}</span>
              </span>
              <span aria-hidden className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-white/85 text-forest-900 opacity-0 transition-[opacity,translate] duration-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 group-focus-visible:opacity-100">
                <ArrowUpRight className="size-4" />
              </span>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>

      {/* phones only: reveals the remaining cards, then hides them again */}
      <div className="mt-4 text-center sm:hidden">
        <button
          ref={toggleRef}
          type="button"
          onClick={toggle}
          aria-expanded={all}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-forest-900/25 bg-white/60 px-6 text-sm font-medium text-forest-900 transition-colors hover:bg-sage"
        >
          {all ? "Show less" : "Show more"}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", all && "rotate-180")} />
        </button>
      </div>
    </>
  );
}
