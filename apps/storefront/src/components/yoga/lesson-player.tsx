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
import { apiCode, apiStatus, vimeoEmbedUrl } from "@/lib/yoga-learn";
import { VideoFrame } from "@/components/yoga/video-frame";

/** `ended`: had access before. `not_enrolled`: never did. `not_found`: bad day or hidden course. */
type Fail = "locked" | "ended" | "not_enrolled" | "not_found" | "error";
type Load = { state: "loading" } | { state: "ready"; lesson: YogaLesson } | { state: Fail };

const linkClass =
  "inline-flex min-h-11 items-center font-medium text-forest-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

/** One lesson, loaded in the browser with the learner's own token. The video comes only from the API's answer. */
export function LessonPlayer({ slug, day }: { slug: string; day: number }) {
  const { ready, signedIn, session } = useAuth();
  // A different account in the same tab starts clean.
  return ready && signedIn ? <Lesson key={session?.user?.id ?? "u"} slug={slug} day={day} /> : <SignedOut ready={ready} />;
}

function SignedOut({ ready }: { ready: boolean }) {
  const pathname = usePathname();
  if (!ready) {
    return (
      <div aria-hidden className="space-y-4">
        <div className="aspect-video w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
        <div className="h-12 w-52 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />
      </div>
    );
  }
  return (
    <p>
      {yogaLearn.lesson.signIn}{" "}
      <Link className={linkClass} href={`${LOGIN_PATH}?next=${encodeURIComponent(pathname)}`}>
        {yogaLearn.signInToContinue}
      </Link>
    </p>
  );
}

function Lesson({ slug, day }: { slug: string; day: number }) {
  const { accessToken } = useAuth();
  const token = useRef<string | null>(accessToken);
  useEffect(() => {
    token.current = accessToken;
  }, [accessToken]);
  const hasToken = !!accessToken;

  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [watched, setWatched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const busy = useRef(false);
  const back = `${site.yogaPath}/courses/${slug}`;

  /** A 403 no_access: did this person ever have access? Ask the course. */
  const whyNoAccess = useCallback(async (): Promise<Fail> => {
    if (!token.current) return "error";
    try {
      const c = await storeApi.yoga.myCourse(slug, token.current);
      return c.enrolment && (c.enrolment.usable || c.enrolment.endsAt) ? "ended" : "not_enrolled";
    } catch (err) {
      return apiStatus(err) === 404 ? "not_found" : "error";
    }
  }, [slug]);

  useEffect(() => {
    if (!hasToken) return;
    let cancelled = false;
    void (async () => {
      let next: Load;
      try {
        const lesson = await storeApi.yoga.lesson(slug, day, token.current!);
        next = { state: "ready", lesson };
        if (!cancelled) setCompleted(lesson.state === "done");
      } catch (err) {
        const status = apiStatus(err);
        if (status === 403 && apiCode(err) === "locked") next = { state: "locked" };
        else if (status === 403) next = { state: await whyNoAccess() };
        else if (status === 404) next = { state: "not_found" };
        else next = { state: "error" };
      }
      if (!cancelled) setLoad(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, day, hasToken, attempt, whyNoAccess]);

  const retryLoad = () => {
    setLoad({ state: "loading" });
    setAttempt((a) => a + 1);
  };

  const lesson = load.state === "ready" ? load.lesson : null;
  // "Shown" means we really embed it. A ref that fails validation behaves exactly like no video.
  const videoShown = lesson ? vimeoEmbedUrl(lesson.video) !== null : false;

  const markComplete = useCallback(async () => {
    if (busy.current || !token.current) return;
    busy.current = true;
    setSaving(true);
    setMessage(null);
    try {
      // `watched: true` only for a video that was shown and played; never for placeholder mode.
      await storeApi.yoga.completeLesson(slug, day, token.current, videoShown && watched ? true : undefined);
      setCompleted(true);
    } catch (err) {
      const status = apiStatus(err);
      const code = apiCode(err);
      if (status === 409 && code === "watch_required") {
        setMessage(videoShown ? yogaLearn.lesson.watchRequired : yogaLearn.lesson.videoUnavailable);
      } else if (status === 403 && code === "locked") {
        setLoad({ state: "locked" });
      } else if (status === 403) {
        setLoad({ state: await whyNoAccess() });
      } else {
        setMessage(yogaLearn.lesson.saveFailed);
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [slug, day, videoShown, watched, whyNoAccess]);

  const onWatched = useCallback(() => setWatched(true), []);

  if (load.state === "loading") {
    return (
      <div aria-hidden className="space-y-4">
        <div className="aspect-video w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
        <div className="h-12 w-52 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />
      </div>
    );
  }

  if (!lesson) {
    const L = yogaLearn.lesson;
    const text: Record<Fail, string> = {
      locked: L.locked,
      ended: L.noAccess,
      not_enrolled: L.notEnrolled,
      not_found: L.notFound,
      error: L.loadFailed,
    };
    const fail = load.state as Fail;
    return (
      <div role="status">
        <p className="text-lg text-forest-900">{text[fail]}</p>
        <p className="mt-3 flex flex-wrap items-center gap-x-6">
          {fail === "error" && (
            <button type="button" className={`${linkClass} cursor-pointer`} onClick={retryLoad}>
              {yogaLearn.retry}
            </button>
          )}
          <Link className={linkClass} href={back}>
            {fail === "ended" ? yogaLearn.renew : fail === "not_enrolled" ? L.enrolLink : L.back}
          </Link>
          {(fail === "ended" || fail === "not_enrolled") && (
            <Link className={linkClass} href={back}>
              {L.back}
            </Link>
          )}
        </p>
      </div>
    );
  }

  const canMark = !completed && !saving && (!videoShown || watched);

  return (
    <div>
      <VideoFrame video={lesson.video} title={lesson.title ?? `Day ${day}`} onWatched={onWatched} />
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
        {videoShown && !watched && !completed && <p className="text-ink-soft">{yogaLearn.lesson.watchHint}</p>}
        {completed && <p className="text-forest-900">{yogaLearn.lesson.completed}</p>}
        {message && <p className="text-red-800">{message}</p>}
      </div>
    </div>
  );
}
