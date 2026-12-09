"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { YogaLesson } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import { site } from "@/content/site";
import { yogaLearn } from "@/content/yoga";
import { LOGIN_PATH } from "@/lib/auth";
import { storeApi } from "@/lib/store";
import { apiCode, apiStatus } from "@/lib/yoga-learn";
import { VideoFrame } from "@/components/yoga/video-frame";

type Load =
  | { state: "loading" }
  | { state: "ready"; lesson: YogaLesson }
  | { state: "locked" | "no_access" | "error" };

const linkClass =
  "inline-flex min-h-11 items-center font-medium text-forest-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

/** One lesson, loaded in the browser with the learner's own token. The video comes only from the API's answer. */
export function LessonPlayer({ slug, day }: { slug: string; day: number }) {
  const { ready, signedIn, accessToken } = useAuth();
  const pathname = usePathname();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [watched, setWatched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const busy = useRef(false);
  const back = `${site.yogaPath}/courses/${slug}`;

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    storeApi.yoga
      .lesson(slug, day, accessToken)
      .then((lesson) => {
        if (cancelled) return;
        setLoad({ state: "ready", lesson });
        setCompleted(lesson.state === "done");
      })
      .catch((err) => {
        if (cancelled) return;
        const code = apiCode(err);
        if (apiStatus(err) === 403 && code === "locked") setLoad({ state: "locked" });
        else if (apiStatus(err) === 403 || apiStatus(err) === 404) setLoad({ state: "no_access" });
        else setLoad({ state: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, day, accessToken]);

  const markComplete = useCallback(async () => {
    if (busy.current || !accessToken) return;
    busy.current = true;
    setSaving(true);
    setMessage(null);
    try {
      await storeApi.yoga.completeLesson(slug, day, accessToken, watched ? true : undefined);
      setCompleted(true);
    } catch (err) {
      setMessage(apiCode(err) === "watch_required" ? yogaLearn.lesson.watchRequired : yogaLearn.lesson.loadFailed);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [accessToken, slug, day, watched]);

  const onEnded = useCallback(() => setWatched(true), []);

  if (!ready || (signedIn && load.state === "loading")) {
    return (
      <div aria-hidden className="space-y-4">
        <div className="aspect-video w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
        <div className="h-12 w-52 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />
      </div>
    );
  }

  if (!signedIn) {
    return (
      <p>
        {yogaLearn.lesson.signIn}{" "}
        <Link className={linkClass} href={`${LOGIN_PATH}?next=${encodeURIComponent(pathname)}`}>
          {yogaLearn.signInToContinue}
        </Link>
      </p>
    );
  }

  if (load.state !== "ready") {
    const text =
      load.state === "locked" ? yogaLearn.lesson.locked : load.state === "no_access" ? yogaLearn.lesson.noAccess : yogaLearn.lesson.loadFailed;
    return (
      <div role="status">
        <p className="text-lg text-forest-900">{text}</p>
        <p className="mt-3">
          <Link className={linkClass} href={back}>
            {load.state === "no_access" ? yogaLearn.renew : yogaLearn.lesson.back}
          </Link>
        </p>
      </div>
    );
  }

  const { lesson } = load;
  const hasVideo = lesson.video !== null;
  const canMark = !completed && !saving && (!hasVideo || watched);

  return (
    <div>
      <VideoFrame video={lesson.video} title={lesson.title ?? `Day ${day}`} onEnded={onEnded} />
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={!canMark}
          onClick={() => void markComplete()}
          className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? yogaLearn.lesson.marking : yogaLearn.lesson.markComplete}
        </button>
        <Link className={linkClass} href={back}>
          {yogaLearn.lesson.back}
        </Link>
      </div>
      <div aria-live="polite" className="mt-3 text-[15px]">
        {hasVideo && !watched && !completed && <p className="text-ink-soft">{yogaLearn.lesson.watchHint}</p>}
        {completed && <p className="text-forest-900">{yogaLearn.lesson.completed}</p>}
        {message && <p className="text-red-800">{message}</p>}
      </div>
    </div>
  );
}
