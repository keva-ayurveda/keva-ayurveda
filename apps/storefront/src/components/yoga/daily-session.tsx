"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@store/storefront-kit/react";
import {
  CHALLENGE_DAYS,
  challengeDay as copy,
  challengeTracker as tracker,
  challengeJoin as join,
  challengePage,
  challengePoses,
  challengeTalks,
} from "@/content/yoga-challenge";
import { site } from "@/content/site";
import { LOGIN_PATH } from "@/lib/auth";
import { PregnancyNote } from "@/components/yoga/pregnancy-note";
import { TrackerForm } from "@/components/yoga/tracker-form";
import { useChallengeView } from "@/components/yoga/use-challenge-view";
import { VideoPlaceholder } from "@/components/yoga/video-placeholder";

const linkClass =
  "inline-flex min-h-11 items-center font-medium text-forest-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

/**
 * One day of the challenge. `day` comes from the URL (1 to 21, checked by the page) and only chooses which talk and
 * practice to show; the tracker appears only when it equals the API's `today`, and the API alone decides the day a
 * check-in is saved for.
 */
export function DailySession({ day }: { day: number }) {
  const { ready, signedIn } = useAuth();
  const pathname = usePathname();
  const { load, set, retry } = useChallengeView();
  const [saved, setSaved] = useState<{ day: number; link: number | null } | null>(null);

  if (!ready || (signedIn && load.state === "loading")) {
    return (
      <div>
        <p role="status" className="sr-only">{join.loading}</p>
        <div aria-hidden className="h-48 w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
      </div>
    );
  }
  if (!signedIn) {
    return (
      <p>
        {copy.signIn}{" "}
        <Link className={linkClass} href={`${LOGIN_PATH}?next=${encodeURIComponent(pathname)}`}>
          {join.signInToContinue}
        </Link>
      </p>
    );
  }
  if (load.state === "error") {
    return (
      <div role="status">
        <p className="text-lg text-forest-900">{copy.loadFailed}</p>
        <button type="button" onClick={retry} className={`${linkClass} cursor-pointer`}>
          {join.retry}
        </button>
      </div>
    );
  }
  if (load.state !== "ready") return null;
  const { view } = load;

  if (!view.run) {
    return (
      <div role="status">
        <p className="text-lg text-forest-900">{copy.notJoined}</p>
        <Link className={linkClass} href={`${site.yogaPath}/challenge`}>
          {copy.join}
        </Link>
      </div>
    );
  }

  const isToday = view.today === day;
  const isFuture = view.today !== null && day > view.today;
  if (isFuture) {
    return (
      <p role="status" className="font-display text-2xl font-semibold text-forest-900">
        {copy.future(day)}
      </p>
    );
  }

  const checkedIn = view.calendar.find((c) => c.dayNumber === day)?.state === "completed";

  return (
    <div className="space-y-10">
      <div aria-live="polite">
        {saved && (
          <div>
            <p className="font-medium text-forest-900">{saved.link === null ? tracker.saved(saved.day) : tracker.savedAs(saved.day)}</p>
            {saved.link !== null && (
              <Link className={linkClass} href={`${site.yogaPath}/challenge/day/${saved.link}`}>
                {tracker.goToDay(saved.link)}
              </Link>
            )}
          </div>
        )}
      </div>
      {!isToday && !saved && (
        <div role="status">
          <p className="font-display text-xl font-semibold text-forest-900">{copy.past}</p>
          <p className="mt-1 text-[15px] text-ink-soft">{view.today === null ? copy.finished : copy.pastHint}</p>
        </div>
      )}

      <section aria-labelledby="step-talk">
        <h2 id="step-talk" className="font-display text-2xl font-semibold text-forest-900">
          {copy.steps.talk}
        </h2>
        <p className="mb-4 mt-2 text-lg text-forest-900">{challengeTalks[day - 1]}</p>
        <VideoPlaceholder />
      </section>

      <section aria-labelledby="step-practice">
        <h2 id="step-practice" className="font-display text-2xl font-semibold text-forest-900">
          {copy.steps.practice}
        </h2>
        <p className="mt-2 text-[15px] text-ink-soft">{copy.practiceIntro}</p>
        <div className="mb-4">
          <PregnancyNote />
        </div>
        <VideoPlaceholder />
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {challengePoses.map((p) => (
            <li key={p.sanskrit} className="rounded-2xl border border-forest-900/10 bg-white/75 px-4 py-3 text-[15px] text-forest-900">
              {copy.poseLine(p.sanskrit, p.english)}
            </li>
          ))}
        </ul>
      </section>

      {isToday && (
        <section aria-labelledby="step-track">
          <h2 id="step-track" className="mb-4 font-display text-2xl font-semibold text-forest-900">
            {copy.steps.track}
          </h2>
          <TrackerForm
            alreadyCheckedIn={checkedIn}
            onSaved={(v) => {
              set(v);
              // The API decides the day (India time). Keep the result here: the form unmounts if that day is no longer this page's.
              const savedDay = v.today ?? day;
              setSaved({
                day: savedDay,
                link: v.today !== null && v.today !== day ? Math.min(CHALLENGE_DAYS, Math.max(1, v.today)) : null,
              });
            }}
          />
        </section>
      )}

      {saved && (
        <section aria-labelledby="step-done">
          <h2 id="step-done" className="font-display text-2xl font-semibold text-forest-900">
            {copy.steps.done}
          </h2>
          <p className="mt-2 text-lg text-forest-900">{copy.doneText}</p>
          <p className="mt-3">
            <Link className={linkClass} href={`${site.yogaPath}/challenge`}>
              {copy.back}
            </Link>
          </p>
        </section>
      )}
      {!saved && (
        <p>
          <Link className={linkClass} href={`${site.yogaPath}/challenge`}>
            {copy.back}
          </Link>
        </p>
      )}
      <p className="text-sm text-ink-soft">
        {challengePage.notAdvice} {challengePage.doctor}
      </p>
    </div>
  );
}
