"use client";

import { useState } from "react";
import Link from "next/link";
import type { YogaChallengeLevel } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import {
  challengeJoin as join,
  challengeLevels,
  challengeParticipant as part,
} from "@/content/yoga-challenge";
import { site } from "@/content/site";
import { LOGIN_PATH } from "@/lib/auth";
import { storeApi } from "@/lib/store";
import { PregnancyNote } from "@/components/yoga/pregnancy-note";
import { ChallengeCalendar } from "@/components/yoga/challenge-calendar";
import { LevelPicker } from "@/components/yoga/level-picker";
import { LevelQuiz } from "@/components/yoga/level-quiz";
import { useChallengeView } from "@/components/yoga/use-challenge-view";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The fixed challenge path: the only return path ever sent to sign-in from here. Nothing the visitor typed goes in it. */
const CHALLENGE_PATH = `${site.yogaPath}/challenge`;

const primaryLink =
  "inline-flex min-h-12 items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";
const ghostButton =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-forest-900/25 px-7 text-sm font-semibold tracking-wide text-forest-900 transition-colors duration-300 hover:bg-sage/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

const levelName = (id: string) => challengeLevels.find((l) => l.id === id)?.name ?? id;

/** Join (quiz or pick), then the participant view. Everything signed-in is read from the API after mount. */
export function ChallengePanel() {
  const { ready, signedIn, accessToken } = useAuth();
  const { load, set, retry } = useChallengeView();
  const [suggested, setSuggested] = useState<YogaChallengeLevel | null>(null);
  const [quizKey, setQuizKey] = useState(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);

  if (!ready || (signedIn && load.state === "loading")) {
    return (
      <div className="space-y-4">
        <p role="status" className="sr-only">{join.loading}</p>
        <div aria-hidden className="h-40 w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
      </div>
    );
  }

  // Only the suggested level is kept; the answers stay inside the quiz and are never sent when joining.
  const onQuiz = (level: YogaChallengeLevel) => {
    setSuggested(level);
    setQuizKey((k) => k + 1);
  };
  const onQuizChange = () => {
    setSuggested(null);
    setQuizKey((k) => k + 1);
  };

  async function start(level: YogaChallengeLevel) {
    if (!accessToken || starting) return;
    setStarting(true);
    setStartError(false);
    try {
      const view = await storeApi.yoga.startChallenge(level, accessToken);
      set(view);
      setSuggested(null);
      setChoosing(false);
    } catch {
      setStartError(true);
    } finally {
      setStarting(false);
    }
  }

  if (!signedIn) {
    return (
      <div className="space-y-8">
        <div className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
          <h2 className="font-display text-2xl font-semibold text-forest-900">{join.signedOutTitle}</h2>
          <p className="mt-2 text-[15px] text-ink-soft">{join.signedOutBody}</p>
          <p className="mt-2 text-[15px] text-ink-soft">{join.quizNotCarried}</p>
          <PregnancyNote />
          <p className="mt-4">
            <Link className={primaryLink} href={`${LOGIN_PATH}?next=${encodeURIComponent(CHALLENGE_PATH)}`}>
              {join.join}
            </Link>
          </p>
        </div>
        <div className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
          <LevelQuiz onResult={onQuiz} onAnswerChange={onQuizChange} />
        </div>
      </div>
    );
  }

  if (load.state === "error") {
    return (
      <div role="status">
        <p className="text-lg text-forest-900">{join.loadFailed}</p>
        <button type="button" onClick={retry} className={`${ghostButton} mt-3`}>
          {join.retry}
        </button>
      </div>
    );
  }
  if (load.state !== "ready") return null;
  const { view } = load;

  if (!view.run || choosing) {
    return (
      <div className="space-y-8">
        <div className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
          <PregnancyNote />
          <LevelPicker
            key={quizKey}
            suggested={suggested}
            busy={starting}
            error={startError}
            onStart={start}
            onCancel={choosing ? () => setChoosing(false) : undefined}
          />
        </div>
        <div className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
          <LevelQuiz onResult={onQuiz} onAnswerChange={onQuizChange} />
        </div>
      </div>
    );
  }

  const { run, today, calendar } = view;
  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
        <h2 className="font-display text-2xl font-semibold text-forest-900">{part.title}</h2>
        <p className="mt-1 text-[15px] text-ink-soft">{part.levelLine(levelName(run.level))}</p>
        {run.finished || today === null ? (
          <div className="mt-4">
            <p className="font-medium text-forest-900">{part.finishedTitle}</p>
            <p className="mt-1 text-[15px] text-ink-soft">{part.finishedBody}</p>
          </div>
        ) : (
          <p className="mt-4">
            <Link className={primaryLink} href={`${CHALLENGE_PATH}/day/${today}`}>
              {part.startDay(today)}
            </Link>
          </p>
        )}
        <PregnancyNote />
        <h3 className="mb-3 mt-8 font-display text-xl font-semibold text-forest-900">{part.calendarTitle}</h3>
        <ChallengeCalendar calendar={calendar} />
        <div className="mt-6">
          <button type="button" onClick={() => setRestartOpen(true)} className={ghostButton}>
            {part.restart}
          </button>
        </div>
      </div>
      <Dialog open={restartOpen} onOpenChange={setRestartOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{part.restartTitle}</DialogTitle>
            <DialogDescription>{part.restartBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" onClick={() => setRestartOpen(false)} className={ghostButton}>
              {part.restartCancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setRestartOpen(false);
                setChoosing(true);
              }}
              className={ghostButton}
            >
              {part.restartConfirm}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
