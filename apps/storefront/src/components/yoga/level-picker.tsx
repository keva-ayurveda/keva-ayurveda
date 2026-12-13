"use client";

import { useState } from "react";
import type { YogaChallengeLevel } from "@store/storefront-kit";
import { challengeJoin as copy, challengeLevels, challengePage, intensityLabels } from "@/content/yoga-challenge";
import { cn } from "@/lib/cn";

const primaryButton =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60";
const ghostButton =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-forest-900/25 px-7 text-sm font-semibold tracking-wide text-forest-900 transition-colors duration-300 hover:bg-sage/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

/** Pick a level (the suggested one is marked and preselected) and start. The parent does the API call. */
export function LevelPicker({
  suggested,
  busy,
  error,
  onStart,
  onCancel,
}: {
  suggested: YogaChallengeLevel | null;
  busy: boolean;
  error: boolean;
  onStart: (level: YogaChallengeLevel) => void;
  onCancel?: () => void;
}) {
  // A new suggestion replaces the choice: the parent re-keys this component when the quiz gives one.
  const [chosen, setChosen] = useState<YogaChallengeLevel | null>(suggested);
  return (
    <fieldset disabled={busy} className="min-w-0">
      <legend className="font-display text-2xl font-semibold text-forest-900">{copy.pickTitle}</legend>
      <p className="mt-2 text-[15px] text-ink-soft">{copy.pickHint}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {challengeLevels.map((l) => (
          <label
            key={l.id}
            className={cn(
              "flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-forest-900/15 bg-white/75 p-4 text-forest-900 transition-colors duration-200 has-[:checked]:border-forest-900 has-[:checked]:bg-sage/40 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest-900 motion-reduce:transition-none",
            )}
          >
            <input
              type="radio"
              name="challenge-level"
              checked={chosen === l.id}
              onChange={() => setChosen(l.id)}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-forest-900"
            />
            <span>
              <span className="block font-display text-lg font-semibold">
                {l.name}
                {suggested === l.id && (
                  <span className="ml-2 rounded-full border border-forest-900/40 px-2 py-0.5 align-middle font-sans text-xs font-medium">
                    {copy.recommended}
                  </span>
                )}
              </span>
              <span className="block text-[15px] text-ink-soft">{challengePage.minutesLine(l.minutes)}</span>
              <span className="block text-[15px] text-ink-soft">
                {challengePage.intensityLine(l.intensity, intensityLabels[l.intensity] ?? "")}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!chosen || busy} onClick={() => chosen && onStart(chosen)} className={primaryButton}>
          {busy ? copy.starting : copy.start}
        </button>
        {onCancel && (
          <button type="button" disabled={busy} onClick={onCancel} className={ghostButton}>
            {copy.cancel}
          </button>
        )}
      </div>
      <p aria-live="polite" className="mt-3 text-[15px] text-red-800">
        {error ? copy.startFailed : ""}
      </p>
    </fieldset>
  );
}
