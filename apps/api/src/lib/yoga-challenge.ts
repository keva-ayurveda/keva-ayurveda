import { CHALLENGE_DAYS, challengeCalendar, challengeDayNumber, type ChallengeDayState } from './yoga';

/** The 21-day challenge as the signed-in customer sees it (Keva-owned; see YOGA.md). */
export type ChallengeView = {
  run: { id: string; level: string; startedOn: string; finished: boolean } | null;
  today: number | null;
  calendar: { dayNumber: number; state: ChallengeDayState }[];
};

/** Pure: no run gives an empty view; after day 21 the run is finished and `today` is null. */
export function challengeView(
  run: { id: string; level: string; startedOn: string } | null,
  checkins: { dayNumber: number }[],
  now: Date,
): ChallengeView {
  if (!run) return { run: null, today: null, calendar: [] };
  const day = challengeDayNumber(run.startedOn, now);
  const finished = day > CHALLENGE_DAYS;
  return {
    run: { id: run.id, level: run.level, startedOn: run.startedOn, finished },
    today: finished ? null : day,
    calendar: challengeCalendar(
      run.startedOn,
      checkins.map((c) => c.dayNumber),
      now,
    ),
  };
}
