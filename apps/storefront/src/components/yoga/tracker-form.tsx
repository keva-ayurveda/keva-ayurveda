"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { YogaChallengeView } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import { challengeTracker as copy } from "@/content/yoga-challenge";
import { site } from "@/content/site";
import { storeApi } from "@/lib/store";
import { apiCode } from "@/lib/yoga-learn";
import { ChoiceGroup } from "@/components/yoga/choice-group";

/*
 * Today's check-in. Mood, energy, water, sleep and the diet note are health data:
 *  - they are sent once, in the request body of POST /v1/yoga/me/challenge/checkin, and nowhere else: not in a URL, query
 *    string, route param, storage, cookie, console, analytics event, error report or page title;
 *  - they live in this component's state only, and are not prefilled from anywhere (the API does not return saved
 *    values, so an update starts empty);
 *  - the form and its inputs carry the `ph-no-capture` class. PostHog here has autocapture and session
 *    replay off and inputs masked (packages/analytics POSTHOG_PRIVACY_DEFAULTS), so the classes are a second lock if
 *    either is ever switched on. `capture_exceptions` is on: errors are caught below and never carry the values.
 * The API decides which day is saved (today); this form never sends a day.
 */

const numberInput =
  "block min-h-12 w-full max-w-40 rounded-2xl border border-forest-900/25 bg-white px-4 text-base text-forest-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

export function TrackerForm({
  day,
  alreadyCheckedIn,
  onSaved,
}: {
  day: number;
  alreadyCheckedIn: boolean;
  onSaved: (view: YogaChallengeView) => void;
}) {
  const { accessToken } = useAuth();
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [water, setWater] = useState("");
  const [sleep, setSleep] = useState("");
  const [diet, setDiet] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savedElsewhere, setSavedElsewhere] = useState<number | null>(null);
  const inFlight = useRef(false);

  const waterN = water.trim() === "" ? NaN : Number(water);
  const sleepN = sleep.trim() === "" ? NaN : Number(sleep);
  const valid =
    mood !== null &&
    energy !== null &&
    Number.isInteger(waterN) && waterN >= 0 && waterN <= 20 &&
    Number.isFinite(sleepN) && sleepN >= 0 && sleepN <= 24;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || mood === null || energy === null || !accessToken || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const note = diet.trim();
      const view = await storeApi.yoga.checkin(
        { mood: mood + 1, energy: energy + 1, waterGlasses: waterN, sleepHours: sleepN, ...(note ? { dietNote: note } : {}) },
        accessToken,
      );
      // The API decides the day (India time); if midnight passed while this page was open, say so.
      const savedDay = view.today ?? day;
      setMessage({ ok: true, text: savedDay === day ? copy.saved(savedDay) : copy.savedAs(savedDay) });
      setSavedElsewhere(savedDay === day ? null : savedDay);
      onSaved(view);
    } catch (err) {
      const code = apiCode(err);
      const text =
        code === "invalid" ? copy.errors.invalid
        : code === "finished" ? copy.errors.finished
        : code === "no_challenge" ? copy.errors.no_challenge
        : copy.errors.generic;
      setMessage({ ok: false, text });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="ph-no-capture space-y-6" noValidate>
      {alreadyCheckedIn && <p className="text-[15px] text-ink-soft">{copy.alreadyDone}</p>}
      <ChoiceGroup legend={copy.moodLegend} options={copy.scale.mood.map((t, i) => `${i + 1}. ${t}`)} value={mood} onChange={setMood} disabled={busy} />
      <ChoiceGroup legend={copy.energyLegend} options={copy.scale.energy.map((t, i) => `${i + 1}. ${t}`)} value={energy} onChange={setEnergy} disabled={busy} />
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="checkin-water" className="mb-2 block text-base font-medium text-forest-900">
            {copy.water}
          </label>
          <input
            id="checkin-water"
            type="number"
            inputMode="numeric"
            min={0}
            max={20}
            step={1}
            value={water}
            onChange={(e) => setWater(e.target.value)}
            disabled={busy}
            aria-describedby="checkin-water-unit"
            className={numberInput}
          />
          <p id="checkin-water-unit" className="mt-1 text-sm text-ink-soft">{copy.waterUnit}</p>
        </div>
        <div>
          <label htmlFor="checkin-sleep" className="mb-2 block text-base font-medium text-forest-900">
            {copy.sleep}
          </label>
          <input
            id="checkin-sleep"
            type="number"
            inputMode="decimal"
            min={0}
            max={24}
            step={0.5}
            value={sleep}
            onChange={(e) => setSleep(e.target.value)}
            disabled={busy}
            aria-describedby="checkin-sleep-unit"
            className={numberInput}
          />
          <p id="checkin-sleep-unit" className="mt-1 text-sm text-ink-soft">{copy.sleepUnit}</p>
        </div>
      </div>
      <div>
        <label htmlFor="checkin-diet" className="mb-2 block text-base font-medium text-forest-900">
          {copy.diet}
        </label>
        <textarea
          id="checkin-diet"
          rows={3}
          maxLength={500}
          value={diet}
          onChange={(e) => setDiet(e.target.value)}
          disabled={busy}
          aria-describedby="checkin-diet-hint"
          className="block w-full rounded-2xl border border-forest-900/25 bg-white px-4 py-3 text-base text-forest-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
        />
        <p id="checkin-diet-hint" className="mt-1 text-sm text-ink-soft">{copy.dietHint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={!valid || busy}
          className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? copy.saving : alreadyCheckedIn ? copy.update : copy.save}
        </button>
        {!valid && !busy && <p className="text-sm text-ink-soft">{copy.needAll}</p>}
      </div>
      <div aria-live="polite" className="text-[15px]">
        {message && <p className={message.ok ? "font-medium text-forest-900" : "text-red-800"}>{message.text}</p>}
        {savedElsewhere !== null && (
          <Link
            href={`${site.yogaPath}/challenge/day/${savedElsewhere}`}
            className="inline-flex min-h-11 items-center font-medium text-forest-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
          >
            {copy.goToDay(savedElsewhere)}
          </Link>
        )}
      </div>
    </form>
  );
}
