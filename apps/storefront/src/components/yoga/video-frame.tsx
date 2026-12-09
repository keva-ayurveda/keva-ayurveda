"use client";

import { useEffect, useRef } from "react";
import { Clapperboard } from "lucide-react";
import type { YogaLesson } from "@store/storefront-kit";
import { yogaLearn } from "@/content/yoga";
import { vimeoEmbedUrl } from "@/lib/yoga-learn";

const VIMEO_ORIGIN = "https://player.vimeo.com";

/**
 * The lesson video. Only a Vimeo id of digits (the format the catalogue holds) is embedded; anything else, and a
 * lesson with no video yet, shows the placeholder. The end of the video is detected through Vimeo's postMessage
 * protocol (the same one its player library speaks): we ask for the `ended` event and accept messages only from
 * the player's origin and from this iframe's own window. `onEnded` fires at most once per mount.
 */
export function VideoFrame({
  video,
  title,
  onEnded,
}: {
  video: YogaLesson["video"];
  title: string;
  onEnded: () => void;
}) {
  const src = vimeoEmbedUrl(video);
  const frame = useRef<HTMLIFrameElement>(null);
  const fired = useRef(false);
  const cb = useRef(onEnded);
  useEffect(() => {
    cb.current = onEnded;
  });

  useEffect(() => {
    if (!src) return;
    fired.current = false;
    const subscribe = () => {
      frame.current?.contentWindow?.postMessage(JSON.stringify({ method: "addEventListener", value: "ended" }), VIMEO_ORIGIN);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== VIMEO_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let data: unknown = e.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const ev = (data as { event?: unknown } | null)?.event;
      if (ev === "ready") subscribe();
      else if (ev === "ended" && !fired.current) {
        fired.current = true;
        cb.current();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [src]);

  if (!src) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-3xl border border-forest-900/10 bg-forest-900/5 p-6 text-center">
        <Clapperboard aria-hidden className="size-8 text-forest-900/70" strokeWidth={1.5} />
        <p className="font-display text-xl font-semibold text-forest-900">{yogaLearn.lesson.videoSoon}</p>
      </div>
    );
  }

  return (
    <div className="aspect-video w-full overflow-hidden rounded-3xl bg-forest-950">
      <iframe
        ref={frame}
        src={src}
        title={yogaLearn.lesson.videoTitle(title)}
        allow="fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => frame.current?.contentWindow?.postMessage(JSON.stringify({ method: "addEventListener", value: "ended" }), VIMEO_ORIGIN)}
        className="size-full border-0"
      />
    </div>
  );
}
