"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * A decorative CSS background photo that is only requested once its section comes within ~1.5 screens of
 * the viewport. A plain `background-image` downloads as soon as the page renders, wherever the section
 * is, so below-the-fold backdrops would otherwise compete with the hero photo for bandwidth.
 * Keeps CSS backgrounds (rather than next/image) so `lg:bg-fixed` parallax still works.
 */
export function DeferredBackdrop({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShow(true);
          io.disconnect();
        }
      },
      { rootMargin: "150% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      className={cn("transition-opacity duration-700", show ? "opacity-100" : "opacity-0", className)}
      style={show ? { backgroundImage: `url('${src}')` } : undefined}
    />
  );
}
