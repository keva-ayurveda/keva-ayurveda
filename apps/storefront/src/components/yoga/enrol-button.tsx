"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { YogaPriceOption } from "@store/storefront-kit";
import { useAuth, openRazorpay } from "@store/storefront-kit/react";
import { site } from "@/content/site";
import { yogaLearn } from "@/content/yoga";
import { LOGIN_PATH } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { storeApi } from "@/lib/store";
import { formatYogaPrice } from "@/lib/yoga-format";
import { apiStatus, enrolErrorText } from "@/lib/yoga-learn";

const POLL_EVERY_MS = 3000;
const POLL_FOR_MS = 60_000;

const buttonClass =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-[color,background-color,box-shadow] duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60";

type Phase = "idle" | "working" | "confirming" | "slow" | "soon";

/**
 * Buy a course. The browser sends only the price option id; the amount given to Razorpay is the one the
 * API returned with the order. Access is shown only after the API confirms it (verify, or the poll): the
 * Razorpay success callback alone never marks anyone enrolled. `onEnrolled` fires once the API says so.
 */
export function EnrolButton({
  courseSlug,
  priceOptions,
  renew = false,
  onEnrolled,
}: {
  courseSlug: string;
  priceOptions: YogaPriceOption[];
  renew?: boolean;
  onEnrolled: () => void;
}) {
  const { ready, signedIn, accessToken } = useAuth();
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const pollUntilUsable = useCallback(
    async (token: string): Promise<boolean> => {
      const stop = Date.now() + POLL_FOR_MS;
      while (alive.current && Date.now() < stop) {
        await new Promise((r) => setTimeout(r, POLL_EVERY_MS));
        if (!alive.current) return false;
        try {
          const c = await storeApi.yoga.myCourse(courseSlug, token);
          if (c.enrolment?.usable) return true;
        } catch {
          /* keep polling until the time is up */
        }
      }
      return false;
    },
    [courseSlug],
  );

  const start = useCallback(
    async (priceOptionId: string) => {
      if (busy.current || !accessToken) return;
      busy.current = true;
      setError(null);
      setPhase("working");
      const token = accessToken;
      try {
        let order;
        try {
          order = await storeApi.yoga.enrol(priceOptionId, token);
        } catch (err) {
          if (apiStatus(err) === 404 && (err as { body?: { error?: string } }).body?.error === "not_found") {
            // Payments are not switched on (or the option is gone): the API is the judge.
            setPhase("soon");
            return;
          }
          throw err;
        }

        const outcome = await openRazorpay({
          keyId: order.keyId,
          orderId: order.razorpayOrderId,
          amount: order.amount,
          currency: order.currency,
          name: site.name,
          description: order.courseTitle,
          themeColor: "#3c6b22",
        });
        if (outcome.status === "unavailable") {
          setError(yogaLearn.errors.gateway);
          setPhase("idle");
          return;
        }
        if (outcome.status === "dismissed") {
          setPhase("idle");
          return;
        }

        setPhase("confirming");
        let verified;
        try {
          verified = await storeApi.yoga.verifyEnrolment(
            {
              paymentId: order.paymentId,
              razorpayOrderId: outcome.payment.razorpay_order_id,
              razorpayPaymentId: outcome.payment.razorpay_payment_id,
              razorpaySignature: outcome.payment.razorpay_signature,
            },
            token,
          );
        } catch (err) {
          const status = apiStatus(err);
          // A server or network failure after paying: the webhook will still confirm, so keep checking.
          if (status === undefined || status >= 500) {
            if (await pollUntilUsable(token)) {
              if (alive.current) onEnrolled();
              return;
            }
            setError(yogaLearn.errors.verify);
            setPhase("idle");
            return;
          }
          throw err;
        }

        if (verified.status === "confirmed" || verified.status === "noop") {
          if (alive.current) onEnrolled();
          return;
        }
        // 202 pending: authorised, not captured yet.
        if (await pollUntilUsable(token)) {
          if (alive.current) onEnrolled();
          return;
        }
        if (alive.current) setPhase("slow");
      } catch (err) {
        if (alive.current) {
          setError(enrolErrorText(err));
          setPhase("idle");
        }
      } finally {
        busy.current = false;
      }
    },
    [accessToken, onEnrolled, pollUntilUsable],
  );

  if (priceOptions.length === 0) return null;

  if (!ready) {
    return <div aria-hidden className="h-12 w-48 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />;
  }

  if (!signedIn) {
    // The return path is this page's own path, never taken from the address bar's query.
    const href = `${LOGIN_PATH}?next=${encodeURIComponent(pathname)}`;
    return (
      <Link href={href} className={buttonClass}>
        {yogaLearn.signInToEnrol}
      </Link>
    );
  }

  if (phase === "soon") {
    return (
      <p role="status" className="inline-flex min-h-12 items-center rounded-full border border-forest-900/30 px-6 text-sm font-medium text-forest-900">
        {yogaLearn.paymentsSoon}
      </p>
    );
  }

  const inFlight = phase === "working" || phase === "confirming";

  return (
    <div>
      <ul className={cn("grid gap-3", priceOptions.length > 1 && "sm:grid-cols-2")}>
        {priceOptions.map((o) => (
          <li key={o.id} className="flex flex-col gap-2">
            <span className="text-sm font-medium text-ink-soft">{o.label}</span>
            <button
              type="button"
              className={buttonClass}
              disabled={inFlight || phase === "slow"}
              onClick={() => void start(o.id)}
            >
              {inFlight
                ? phase === "confirming"
                  ? yogaLearn.confirming
                  : yogaLearn.enrolling
                : `${renew ? yogaLearn.renew : yogaLearn.enrol}: ${formatYogaPrice(o.amount, o.accessDays)}`}
            </button>
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="mt-3 text-[15px]">
        {phase === "slow" && <p className="text-forest-900">{yogaLearn.stillConfirming}</p>}
        {phase === "confirming" && <p className="text-ink-soft">{yogaLearn.confirming}</p>}
        {error && (
          <p role="alert" className="text-red-800">
            {error}{" "}
            <button type="button" className="min-h-11 cursor-pointer font-medium underline underline-offset-4" onClick={() => setError(null)}>
              {yogaLearn.retry}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
