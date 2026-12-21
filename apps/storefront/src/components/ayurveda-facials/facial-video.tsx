"use client";

import Image from "next/image";
import { useState } from "react";
import { Play } from "lucide-react";

/** The facials page's patient video: a still picture with a play button; YouTube loads only on click. */
export function FacialVideo({ id, title }: { id: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl bg-forest-900 shadow-soft">
      {playing ? (
        <iframe
          className="absolute inset-0 size-full"
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Play video: ${title}`} className="group absolute inset-0 cursor-pointer">
          <Image src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" fill sizes="(min-width: 1024px) 48rem, 92vw" className="object-cover" />
          <span aria-hidden className="absolute inset-0 bg-forest-950/30 transition-colors duration-300 group-hover:bg-forest-950/20" />
          <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-sage text-forest-950 shadow-[0_0_0_8px_rgb(245_242_234/0.25)] transition-transform duration-300 group-hover:scale-105">
            <Play aria-hidden className="ml-0.5 size-6 fill-current" />
          </span>
        </button>
      )}
    </div>
  );
}
