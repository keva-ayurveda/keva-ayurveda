"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@store/storefront-kit/react";
import type { YogaCourse } from "@store/storefront-kit";
import { site } from "@/content/site";
import { yogaLearn } from "@/content/yoga";
import { storeApi } from "@/lib/store";
import { EnrolButton } from "@/components/yoga/enrol-button";

interface Props {
  course: Pick<YogaCourse, "slug" | "title" | "price" | "enrollable">;
  paymentsOn: boolean;
}

/**
 * The part of the course page that depends on who is looking: the Enrol button, or "You're enrolled" with a link to
 * the partner's site. Keyed on the user id, so a different account in the same tab starts from an empty state.
 */
export function CourseAccess(props: Props) {
  const { ready, signedIn, session } = useAuth();
  // Nothing to show to a visitor who cannot buy: no skeleton, no layout shift.
  if (!props.course.enrollable && (!ready || !signedIn)) return null;
  return <CourseAccessFor key={session?.user?.id ?? "anon"} {...props} />;
}

function CourseAccessFor({ course, paymentsOn }: Props) {
  const { ready, signedIn, accessToken } = useAuth();
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [paying, setPaying] = useState(false);
  const token = useRef<string | null>(accessToken);
  useEffect(() => {
    token.current = accessToken;
  }, [accessToken]);

  /** True when the signed-in customer has an active enrolment in this course. Null when it could not be read. */
  const read = useCallback(async (): Promise<boolean | null> => {
    const t = token.current;
    if (!t) return null;
    try {
      const list = await storeApi.yoga.myEnrolments(t);
      return list.some((e) => e.courseSlug === course.slug && e.status === "active");
    } catch {
      return null;
    }
  }, [course.slug]);

  /** Re-read after a payment. Keeps the old view on a failed read. */
  const refresh = useCallback(async (): Promise<boolean> => {
    const r = await read();
    if (r !== null) setEnrolled(r);
    return r === true;
  }, [read]);

  const hasToken = !!accessToken;
  useEffect(() => {
    if (!signedIn || !hasToken) return;
    let cancelled = false;
    void read().then((r) => {
      if (!cancelled) setEnrolled(r ?? false);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, hasToken, read]);

  const waiting = !ready || (signedIn && enrolled === null);
  const showEnrolled = signedIn && enrolled === true && !paying;
  const canBuy = course.enrollable && !!course.price;
  const showEnrol = !waiting && canBuy && (!enrolled || paying);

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
            {yogaLearn.enrolled.text}
          </h2>
          <a
            href={site.yogaProvider.url}
            target="_blank"
            rel="noopener"
            className="mt-4 inline-flex min-h-12 items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
          >
            {yogaLearn.enrolled.link}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      ) : (
        <h2 id="access-title" className="sr-only">Enrol</h2>
      )}

      {showEnrol && (
        <EnrolButton
          courseSlug={course.slug}
          courseTitle={course.title}
          price={course.price!}
          paymentsOn={paymentsOn}
          onEnrolled={refresh}
          onBusyChange={setPaying}
        />
      )}
    </section>
  );
}
