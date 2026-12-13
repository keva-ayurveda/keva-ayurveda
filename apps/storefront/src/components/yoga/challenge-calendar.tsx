import Link from "next/link";
import { Check } from "lucide-react";
import type { YogaChallengeView } from "@store/storefront-kit";
import { challengeParticipant as copy } from "@/content/yoga-challenge";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";

const stateStyle: Record<string, string> = {
  completed: "border-forest-900 bg-forest-900 text-ivory",
  today: "border-gold-700 bg-white text-forest-900 ring-2 ring-gold-700",
  skipped: "border-dashed border-forest-900/40 bg-transparent text-forest-900",
  upcoming: "border-forest-900/15 bg-white/60 text-ink-soft",
};

/** The 21 days. Each day is a link to its page and says its state in words for screen readers; the look is a second cue. */
export function ChallengeCalendar({ calendar }: { calendar: YogaChallengeView["calendar"] }) {
  return (
    <div>
      <ol className="grid grid-cols-5 gap-2 sm:grid-cols-7">
        {calendar.map(({ dayNumber, state }) => (
          <li key={dayNumber}>
            <Link
              href={`${site.yogaPath}/challenge/day/${dayNumber}`}
              aria-current={state === "today" ? "date" : undefined}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center rounded-2xl border px-1 py-1 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 motion-reduce:transition-none",
                stateStyle[state] ?? stateStyle.upcoming,
              )}
            >
              <span aria-hidden className="flex items-center gap-1">
                {dayNumber}
                {state === "completed" && <Check className="size-3.5" strokeWidth={2.5} />}
              </span>
              <span aria-hidden className="text-[10px] font-medium leading-tight">
                {state === "today" ? "Today" : state === "skipped" ? "–" : ""}
              </span>
              <span className="sr-only">{copy.dayLabel(dayNumber, copy.days[state] ?? state)}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-ink-soft">{copy.legend}</p>
    </div>
  );
}
