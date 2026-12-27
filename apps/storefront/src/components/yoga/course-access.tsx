"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@store/storefront-kit/react";
import type { YogaCourse, YogaEnrolmentSummary } from "@store/storefront-kit";
import { site } from "@/content/site";
import { yogaLearn } from "@/content/yoga";
import { storeApi } from "@/lib/store";
import { formatYogaDate } from "@/lib/yoga-format";
import { EnrolButton } from "@/components/yoga/enrol-button";

interface Props {
  course: Pick<YogaCourse, "slug" | "title" | "price" | "enrollable">;
  paymentsOn: boolean;
}

/**
 * The part of the course page that depends on who is looking: the Enrol button, or "You're enrolled" with the date
 * access runs until and a link to the partner's login page; a Renew button once access has ended or ends within a
 * few days (the API decides that: `renewable`). Keyed on the user id, so a different account in the same tab starts from an empty state.
 */
export function CourseAccess(props: Props) {
  const { ready, signedIn, session } = useAuth();
  // Nothing to show to a visitor who cannot buy: no skeleton, no layout shift.
  if (!props.course.enrollable && (!ready || !signedIn)) return null;
  return <CourseAccessFor key={session?.user?.id ?? "anon"} {...props} />;
}

function CourseAccessFor({ course, paymentsOn }: Props) {
  const { ready, signedIn, accessToken } = useAuth();
  /** The customer's paid enrolment in this course; `false` when there is none, null while unknown. */
  const [enrolment, setEnrolment] = useState<YogaEnrolmentSummary | false | null>(null);
  const [paying, setPaying] = useState(false);
  const token = useRef<string | null>(accessToken);
  useEffect(() => {
    token.current = accessToken;
  }, [accessToken]);

  /** The signed-in customer's paid enrolment in this course (cancelled ones count as none). Null when it could not be read. */
  const read = useCallback(async (): Promise<YogaEnrolmentSummary | false | null> => {
    const t = token.current;
    if (!t) return null;
    try {
      const list = await storeApi.yoga.myEnrolments(t);
      return list.find((e) => e.courseSlug === course.slug && e.status !== "cancelled") ?? false;
    } catch {
      return null;
    }
  }, [course.slug]);

  /** Re-read after a payment. Keeps the old view on a failed read. */
  const refresh = useCallback(async (): Promise<boolean> => {
    const r = await read();
    if (r !== null) setEnrolment(r);
    return !!r && r.status === "active";
  }, [read]);

  const hasToken = !!accessToken;
  useEffect(() => {
    if (!signedIn || !hasToken) return;
    let cancelled = false;
    void read().then((r) => {
      if (!cancelled) setEnrolment(r ?? false);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, hasToken, read]);

  const waiting = !ready || (signedIn && enrolment === null);
  const held = signedIn && enrolment ? enrolment : null;
  const ended = held?.status === "ended";
  const showEnrolled = !!held;
  const canBuy = course.enrollable && !!course.price;
  // First purchase, or a renewal once the API offers one. Stays mounted while a payment is in progress.
  const renew = !!held;
  const showEnrol = !waiting && canBuy && (!held || held.renewable || paying);
  const date = held?.endsAt ? formatYogaDate(held.endsAt) : "";
  const linkClass =
    "font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

  if (!canBuy && !showEnrolled) return null;

  return (
    <section aria-labelledby="access-title" className="mt-6 border-t border-forest-900/10 pt-6">
      {waiting ? (
        <div aria-hidden className="space-y-3">
          <div className="h-6 w-48 rounded bg-forest-900/10 motion-safe:animate-pulse" />
          <div className="h-12 w-56 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />
        </div>
      ) : showEnrolled ? (
        <div>
          <h2 id="access-title" className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">
            {ended ? yogaLearn.enrolled.endedTitle : yogaLearn.enrolled.text}
          </h2>
          {date && (
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-forest-900">
              {ended
                ? yogaLearn.enrolled.ended(date)
                : held?.renewable
                  ? yogaLearn.enrolled.renewSoon(date)
                  : yogaLearn.enrolled.until(date)}
            </p>
          )}
          {!ended && held?.loginEmailFailed && (
            <p role="status" className="mt-2 text-[0.9375rem] leading-relaxed text-forest-900">{yogaLearn.enrolled.emailFailed}</p>
          )}
          {!ended && (
          <a
            href={site.yogaProvider.loginUrl}
            target="_blank"
            rel="noopener"
            className="mt-4 inline-flex min-h-12 items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
          >
            {yogaLearn.enrolled.link}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          )}
          {!ended && (
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              {yogaLearn.enrolled.firstTime.before}
              <a href={site.yogaProvider.passwordUrl} target="_blank" rel="noopener" className={linkClass}>
                {yogaLearn.enrolled.firstTime.link}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              {yogaLearn.enrolled.firstTime.after}
            </p>
          )}
        </div>
      ) : (
        <h2 id="access-title" className="sr-only">Enrol</h2>
      )}

      {showEnrol && (
        <div className={showEnrolled ? "mt-5" : undefined}>
        <EnrolButton
          key={renew ? "renew" : "enrol"}
          renew={renew}
          paidUntil={held?.endsAt ?? null}
          courseSlug={course.slug}
          courseTitle={course.title}
          price={course.price!}
          paymentsOn={paymentsOn}
          onEnrolled={refresh}
          onBusyChange={setPaying}
        />
        </div>
      )}
    </section>
  );
}
