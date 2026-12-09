"use client";

import { useState } from "react";
import type { YogaChallengeLevel, YogaQuizAnswers } from "@store/storefront-kit";
import { challengeLevels, challengeQuiz, challengeQuizCopy as copy } from "@/content/yoga-challenge";
import { storeApi } from "@/lib/store";
import { ChoiceGroup } from "@/components/yoga/choice-group";

const primaryButton =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * The five-question quiz. Answers are health data: they live only in this component's state, go to the API in the
 * request body of POST /v1/yoga/challenge/recommend (which needs no sign-in and stores nothing), and are handed to
 * `onResult` for the parent to send with "start" if the visitor is signed in. Never in a URL, storage, log or event.
 * The form carries `ph-no-capture` (see tracker-form.tsx for what PostHog does on this site today).
 */
export function LevelQuiz({ onResult }: { onResult: (level: YogaChallengeLevel, answers: YogaQuizAnswers) => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<YogaChallengeLevel | null>(null);
  const count = Object.keys(answers).length;
  const complete = count === challengeQuiz.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!complete || busy) return;
    setBusy(true);
    setError(false);
    try {
      const { level } = await storeApi.yoga.recommendLevel(answers);
      setDone(level);
      onResult(level, answers);
    } catch {
      // Deliberately nothing logged: the request held health answers.
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const name = done ? challengeLevels.find((l) => l.id === done)?.name : null;

  return (
    <form onSubmit={submit} className="ph-no-capture space-y-6" aria-labelledby="quiz-title" data-ph-no-capture>
      <div>
        <h3 id="quiz-title" className="font-display text-2xl font-semibold text-forest-900">
          {copy.title}
        </h3>
        <p className="mt-2 text-[15px] text-ink-soft">{copy.intro}</p>
      </div>
      {challengeQuiz.map((q) => (
        <ChoiceGroup
          key={q.id}
          legend={q.question}
          options={q.options}
          value={answers[q.id] ?? null}
          onChange={(i) => {
            setAnswers((a) => ({ ...a, [q.id]: i }));
            setDone(null);
          }}
          columns
          disabled={busy}
        />
      ))}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={!complete || busy} className={primaryButton}>
          {busy ? copy.submitting : copy.submit}
        </button>
        <p className="text-sm text-ink-soft">{complete ? "" : `${copy.progress(count, challengeQuiz.length)}. ${copy.needAll}`}</p>
      </div>
      <div aria-live="polite" className="text-[15px]">
        {name && <p className="font-medium text-forest-900">{copy.result(name)}</p>}
        {error && <p className="text-red-800">{copy.failed}</p>}
      </div>
    </form>
  );
}
