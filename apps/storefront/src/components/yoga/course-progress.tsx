"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { YogaLearnerCourse, YogaPriceOption } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import { site } from "@/content/site";
import { yogaLearn } from "@/content/yoga";
import { storeApi } from "@/lib/store";
import { dayStateText, formatIstDate } from "@/lib/yoga-learn";
import { EnrolButton } from "@/components/yoga/enrol-button";

type Load = { state: "loading" } | { state: "ready"; data: YogaLearnerCourse | null } | { state: "error" };

/**
 * The part of the course page that depends on who is looking. Signed out: the Enrol button (sign-in link).
 * Signed in without an enrolment: the Enrol button. Enrolled: progress, day list, access date and, once access
 * has ended, Renew. Nothing customer-specific is rendered on the server.
 */
export function CourseAccess({
  slug,
  enrollable,
  priceOptions,
}: {
  slug: string;
  enrollable: boolean;
  priceOptions: YogaPriceOption[];
}) {
  const { ready, signedIn, accessToken } = useAuth();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  const fetchLoad = useCallback(async (): Promise<Load> => {
    if (!accessToken) return { state: "loading" };
    try {
      return { state: "ready", data: await storeApi.yoga.myCourse(slug, accessToken) };
    } catch (err) {
      // 404 / 403: not enrolled (or the course is not open to this person): treat as no enrolment.
      const status = (err as { status?: number } | null)?.status;
      return status === 404 || status === 403 ? { state: "ready", data: null } : { state: "error" };
    }
  }, [slug, accessToken]);

  const refresh = useCallback(() => {
    void fetchLoad().then(setLoad);
  }, [fetchLoad]);

  useEffect(() => {
    if (!signedIn || !accessToken) return;
    let cancelled = false;
    void fetchLoad().then((l) => {
      if (!cancelled) setLoad(l);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, accessToken, fetchLoad]);

  const shell = (children: React.ReactNode) => (
    <section aria-labelledby="access-title" className="mt-10 rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-8">
      {children}
    </section>
  );

  if (!ready || (signedIn && load.state === "loading")) {
    return shell(
      <div aria-hidden className="space-y-3">
        <div className="h-6 w-48 rounded bg-forest-900/10 motion-safe:animate-pulse" />
        <div className="h-12 w-56 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />
      </div>,
    );
  }

  if (signedIn && load.state === "error") {
    return shell(<p role="alert" className="text-red-800">{yogaLearn.progress.loadFailed}</p>);
  }

  const enrolment = signedIn && load.state === "ready" ? load.data?.enrolment ?? null : null;

  if (!enrolment) {
    if (!enrollable || priceOptions.length === 0) return null;
    return shell(
      <>
        <h2 id="access-title" className="sr-only">Enrol</h2>
        <EnrolButton courseSlug={slug} priceOptions={priceOptions} onEnrolled={refresh} />
      </>,
    );
  }

  const days = load.state === "ready" && load.data ? load.data.days : [];
  const real = days.filter((d) => d.state !== "coming_soon");
  const done = days.filter((d) => d.state === "done").length;
  const total = real.length || days.length;
  const ended = !enrolment.usable;
  const until = enrolment.endsAt ? formatIstDate(enrolment.endsAt) : null;
  const p = yogaLearn.progress;

  return shell(
    <>
      <h2 id="access-title" className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">{p.title}</h2>
      <p className="mt-2 text-[15px] text-ink-soft">
        {ended ? p.accessEnded(until) : until ? p.accessUntil(until) : null}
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

      {ended && enrollable && priceOptions.length > 0 && (
        <div className="mt-6">
          <EnrolButton courseSlug={slug} priceOptions={priceOptions} renew onEnrolled={refresh} />
        </div>
      )}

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
    </>,
  );
}
