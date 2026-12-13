"use client";

import { useEffect, useRef, useState } from "react";
import { Clapperboard } from "lucide-react";
import type { YogaLesson } from "@store/storefront-kit";
import { yogaLearn } from "@/content/yoga";
import { vimeoEmbedUrl } from "@/lib/yoga-learn";

const VIMEO_ORIGIN = "https://player.vimeo.com";
const READY_TIMEOUT_MS = 20_000;
const WATCHED_AT = 0.95;
/** Current and legacy player event names: `timeupdate` / `playProgress`, `ended` / `finish`. */
const EVENTS = ["ended", "finish", "timeupdate", "playProgress", "play", "error"] as const;

/**
 * The lesson video. Only a Vimeo id of digits is embedded; anything else, and a lesson with no video yet, shows the
 * placeholder (the player page uses the same `vimeoEmbedUrl` check to decide whether a video is "shown").
 * Playback is followed through Vimeo's postMessage protocol (the one its player library speaks): we subscribe to
 * `ended`/`finish`, `timeupdate`/`playProgress`, `play` and `error`, accepting messages only from the player's origin and this iframe's own window.
 * `onWatched` fires once, on `ended` or at 95% played. If the player reports an error, or says nothing within 20 s,
 * the learner is told the video did not load and can reload it. There is no way to complete without playback.
 */
export function VideoFrame({
  video,
  title,
  onWatched,
}: {
  video: YogaLesson["video"];
  title: string;
  onWatched: () => void;
}) {
  const src = vimeoEmbedUrl(video);
  const frame = useRef<HTMLIFrameElement>(null);
  const fired = useRef(false);
  const cb = useRef(onWatched);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    cb.current = onWatched;
  });

  useEffect(() => {
    if (!src) return;
    let heard = false;
    let playing = false;
    const subscribe = () => {
      const w = frame.current?.contentWindow;
      if (!w) return;
      for (const value of EVENTS) w.postMessage(JSON.stringify({ method: "addEventListener", value }), VIMEO_ORIGIN);
    };
    const timer = setTimeout(() => {
      if (!heard) setFailed(true);
    }, READY_TIMEOUT_MS);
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
      const msg = data as { event?: unknown; data?: { percent?: unknown } } | null;
      if (!msg || typeof msg.event !== "string") return;
      if (msg.event === "ready") {
        heard = true;
        setFailed(false);
        subscribe();
      } else if (msg.event === "error") {
        // An error that names a `method` is a rejected call, not a failed video; and a video that has played is fine.
        const rejectedCall = typeof (msg.data as { method?: unknown } | undefined)?.method === "string";
        if (!rejectedCall && !playing) setFailed(true);
      } else if (
        msg.event === "ended" ||
        msg.event === "finish" ||
        ((msg.event === "timeupdate" || msg.event === "playProgress") && typeof msg.data?.percent === "number" && msg.data.percent >= WATCHED_AT)
      ) {
        heard = true;
        playing = true;
        if (!fired.current) {
          fired.current = true;
          cb.current();
        }
      } else {
        heard = true;
        if (msg.event === "play" || msg.event === "timeupdate" || msg.event === "playProgress") {
          playing = true;
          setFailed(false);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [src, attempt]);

  if (!src) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-3xl border border-forest-900/10 bg-forest-900/5 p-6 text-center">
        <Clapperboard aria-hidden className="size-8 text-forest-900/70" strokeWidth={1.5} />
        <p className="font-display text-xl font-semibold text-forest-900">{yogaLearn.lesson.videoSoon}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="aspect-video w-full overflow-hidden rounded-3xl bg-forest-950">
        <iframe
          key={attempt}
          ref={frame}
          src={src}
          title={yogaLearn.lesson.videoTitle(title)}
          allow="fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => {
            const w = frame.current?.contentWindow;
            if (w) for (const value of EVENTS) w.postMessage(JSON.stringify({ method: "addEventListener", value }), VIMEO_ORIGIN);
          }}
          className="size-full border-0"
        />
      </div>
      <div aria-live="polite" className="mt-3 text-[15px]">
        {failed && (
          <p role="alert" className="text-red-800">
            {yogaLearn.lesson.videoDidNotLoad}{" "}
            <button
              type="button"
              className="min-h-11 cursor-pointer font-medium underline underline-offset-4"
              onClick={() => {
                setFailed(false);
                setAttempt((a) => a + 1);
              }}
            >
              {yogaLearn.lesson.reload}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
