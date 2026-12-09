"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { YogaLearnerCourse, YogaPriceOption } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import { site } from "@/content/site";
import { yogaLearn } from "@/content/yoga";
import { storeApi } from "@/lib/store";
import { dayStateText, formatIstDate } from "@/lib/yoga-learn";
import { EnrolButton } from "@/components/yoga/enrol-button";

type Load = { state: "loading" } | { state: "ready"; data: YogaLearnerCourse | null } | { state: "error" };

interface Props {
  slug: string;
  enrollable: boolean;
  paymentsOn: boolean;
  priceOptions: YogaPriceOption[];
}

/**
 * The part of the course page that depends on who is looking. The per-customer view is keyed on the user id,
 * so a different account in the same tab starts from an empty state and never shows the last person's progress.
 */
export function CourseAccess(props: Props) {
  const { ready, signedIn, session } = useAuth();
  // Nothing to show to a visitor who cannot buy: no skeleton, no layout shift.
  if (!props.enrollable && (!ready || !signedIn)) return null;
  return <CourseAccessFor key={session?.user?.id ?? "anon"} {...props} />;
}

function CourseAccessFor({ slug, enrollable, paymentsOn, priceOptions }: Props) {
  const { ready, signedIn, accessToken } = useAuth();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [retryNote, setRetryNote] = useState(false);
  const [paying, setPaying] = useState(false);
  const token = useRef<string | null>(accessToken);
  useEffect(() => {
    token.current = accessToken;
  }, [accessToken]);

  const fetchLoad = useCallback(async (): Promise<Load> => {
    const t = token.current;
    if (!t) return { state: "loading" };
    try {
      return { state: "ready", data: await storeApi.yoga.myCourse(slug, t) };
    } catch (err) {
      // 404 / 403: no such enrolment for this person; treat as not enrolled.
      const status = (err as { status?: number } | null)?.status;
      return status === 404 || status === 403 ? { state: "ready", data: null } : { state: "error" };
    }
  }, [slug]);

  /** Re-read after a payment. True once the enrolment is usable. Keeps the old view on a failed read. */
  const refresh = useCallback(async (): Promise<boolean> => {
    const l = await fetchLoad();
    if (l.state === "ready") setLoad(l);
    return l.state === "ready" && !!l.data?.enrolment?.usable;
  }, [fetchLoad]);

  const retry = useCallback(async () => {
    const l = await fetchLoad();
    setLoad(l);
    setRetryNote(l.state === "error");
  }, [fetchLoad]);

  const hasToken = !!accessToken;
  useEffect(() => {
    if (!signedIn || !hasToken) return;
    let cancelled = false;
    void fetchLoad().then((l) => {
      if (!cancelled) setLoad(l);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, hasToken, fetchLoad]);

  const waiting = !ready || (signedIn && load.state === "loading");
  const failed = signedIn && load.state === "error";
  const enrolment = signedIn && load.state === "ready" ? load.data?.enrolment ?? null : null;
  // Defensive against an older API that returns a pending row as { usable: false, endsAt: null }.
  const enrolled = !!enrolment && (enrolment.usable || enrolment.endsAt !== null);
  const ended = enrolled && !enrolment!.usable;
  const days = enrolled && load.state === "ready" && load.data ? load.data.days : [];
  const p = yogaLearn.progress;
  const canBuy = enrollable && priceOptions.length > 0;
  // One stable slot for the button: it stays mounted for the whole payment, whatever the view does around it.
  // Nothing to offer and nothing to show: render nothing (no card, no skeleton).
  const nothing = !canBuy && !enrolled && !failed && !paying;
  const showEnrol = !waiting && !failed && canBuy && (!enrolled || ended || paying);

  const done = days.filter((d) => d.state === "done").length;
  const real = days.filter((d) => d.state !== "coming_soon");
  const total = real.length || days.length;

  if (nothing) return null;

  return (
    <section aria-labelledby="access-title" className="mt-10 rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-8">
      {waiting ? (
        <div aria-hidden className="space-y-3">
          <div className="h-6 w-48 rounded bg-forest-900/10 motion-safe:animate-pulse" />
          <div className="h-12 w-56 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />
        </div>
      ) : failed ? (
        <p role="alert" className="text-red-800">
          {retryNote ? p.stillFailing : p.loadFailed}{" "}
          <button type="button" className="min-h-11 cursor-pointer font-medium underline underline-offset-4" onClick={() => void retry()}>
            {yogaLearn.retry}
          </button>
        </p>
      ) : enrolled ? (
        <div>
          <h2 id="access-title" className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">{p.title}</h2>
          <p className="mt-2 text-[15px] text-ink-soft">
            {ended ? p.accessEnded(enrolment!.endsAt ? formatIstDate(enrolment!.endsAt) : null) : enrolment!.endsAt ? p.accessUntil(formatIstDate(enrolment!.endsAt)) : null}
          </p>
          <p className="mt-4 text-lg font-medium text-forest-900">{p.summary(done, total)}</p>
          <div
            role="progressbar"
            aria-label={p.title}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={p.summary(done, total)}
            className="mt-2 h-2.5 overflow-hidden rounded-full bg-forest-900/10"
          >
            <div className="h-full rounded-full bg-forest-900 motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
          </div>
        </div>
      ) : (
        <h2 id="access-title" className="sr-only">Enrol</h2>
      )}

      {showEnrol && (
        <div className={enrolled ? "mt-6" : undefined}>
          <EnrolButton
            courseSlug={slug}
            priceOptions={priceOptions}
            renew={enrolled}
            paymentsOn={paymentsOn}
            onEnrolled={refresh}
            onBusyChange={setPaying}
          />
        </div>
      )}

      {enrolled && (
        <ol className="mt-6 grid gap-x-8 sm:grid-cols-2">
          {days.map((d) => {
            const label = (
              <>
                <span className="font-medium text-forest-900">Day {d.dayNumber}{d.title ? <span className="font-normal text-ink-soft">: {d.title}</span> : null}</span>
                <span className="block text-sm text-ink-soft">{dayStateText(d)}</span>
              </>
            );
            const linkable = !ended && (d.state === "open" || d.state === "done");
            return (
              <li key={d.dayNumber} className="border-b border-forest-900/10">
                {linkable ? (
                  <Link
                    href={`${site.yogaPath}/courses/${slug}/day/${d.dayNumber}`}
                    className="block min-h-11 py-2.5 text-[15px] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
                  >
                    {label}
                  </Link>
                ) : (
                  <div className="min-h-11 py-2.5 text-[15px]">{label}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
