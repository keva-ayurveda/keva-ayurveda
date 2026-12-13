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
import { apiStatus, enrolErrorText, isFinalVerifyFailure } from "@/lib/yoga-learn";

const FAST_POLL = { every: 3000, forMs: 60_000 };
/** Gaps (ms) between re-reads after the window is closed: at about 5 s, 15 s and 30 s. */
const DISMISS_CHECKS = [5000, 10_000, 15_000];
const SLOW_POLL = { every: 15_000, forMs: 600_000 };

const buttonClass =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-[color,background-color,box-shadow] duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * idle / working: before Razorpay reports a payment ("you have not been charged" is true, buttons work).
 * confirming / slow / slowStopped / confirmed / paidFailed: after it. The pay buttons stay disabled for the
 * rest of this page view, so a second payment cannot be started from here.
 */
type Phase = "idle" | "working" | "checking" | "confirming" | "slow" | "slowStopped" | "confirmed" | "paidFailed" | "soon";
const isBusy = (p: Phase) => p !== "idle" && p !== "soon";

/**
 * Buy a course. The browser sends only the price option id; the amount given to Razorpay is the one the
 * API returned with the order. Access is shown only after the API confirms it (verify, or a poll): the
 * Razorpay success callback alone never marks anyone enrolled. `onEnrolled` re-reads the course and says
 * whether the enrolment is now usable. `onBusyChange` lets the parent keep this component mounted mid-flow.
 */
export function EnrolButton({
  courseSlug,
  priceOptions,
  renew = false,
  paymentsOn = true,
  onEnrolled,
  onBusyChange,
}: {
  courseSlug: string;
  priceOptions: YogaPriceOption[];
  renew?: boolean;
  paymentsOn?: boolean;
  onEnrolled: () => Promise<boolean>;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { ready, signedIn, accessToken } = useAuth();
  const pathname = usePathname();
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const lastOption = useRef<string | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  // The newest session token, read at call time: it can refresh while the Razorpay window is open.
  const token = useRef<string | null>(accessToken);
  useEffect(() => {
    token.current = accessToken;
  }, [accessToken]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const setPhase = useCallback(
    (p: Phase) => {
      setPhaseState(p);
      onBusyChange?.(isBusy(p));
    },
    [onBusyChange],
  );

  const poll = useCallback(
    async (cfg: { every: number; forMs: number }): Promise<boolean> => {
      const stop = Date.now() + cfg.forMs;
      while (alive.current && Date.now() < stop) {
        await new Promise((r) => setTimeout(r, cfg.every));
        if (!alive.current || !token.current) continue;
        try {
          const c = await storeApi.yoga.myCourse(courseSlug, token.current);
          if (c.enrolment?.usable) return true;
        } catch {
          /* keep polling until the time is up */
        }
      }
      return false;
    },
    [courseSlug],
  );

  /** Payment is confirmed server-side: re-read the course. If that fails or lags, keep asking, never a stuck spinner. */
  const loadCourse = useCallback(async () => {
    setPhase("confirmed");
    const ok = await onEnrolled().catch(() => false);
    if (!alive.current) return;
    if (ok) setPhase("idle");
  }, [onEnrolled, setPhase]);

  const afterPayment = useCallback(
    async (order: { paymentId: string }, paid: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
      setReference(paid.razorpay_payment_id);
      setPhase("confirming");
      let confirmed = false;
      try {
        const t = token.current;
        if (!t) throw Object.assign(new Error("no token"), { status: 401 });
        const v = await storeApi.yoga.verifyEnrolment(
          {
            paymentId: order.paymentId,
            razorpayOrderId: paid.razorpay_order_id,
            razorpayPaymentId: paid.razorpay_payment_id,
            razorpaySignature: paid.razorpay_signature,
          },
          t,
        );
        confirmed = v.status === "confirmed" || v.status === "noop";
      } catch (err) {
        if (isFinalVerifyFailure(err)) {
          if (alive.current) setPhase("paidFailed");
          return;
        }
        // Anything else (expired token, 404, 429, 5xx, network): the payment may well have gone through. Poll.
      }
      if (!confirmed) {
        confirmed = await poll(FAST_POLL);
        if (!confirmed) {
          if (!alive.current) return;
          setPhase("slow");
          confirmed = await poll(SLOW_POLL);
          if (!alive.current) return;
          if (!confirmed) {
            setPhase("slowStopped");
            return;
          }
        }
      }
      if (alive.current) await loadCourse();
    },
    [poll, loadCourse, setPhase],
  );

  const start = useCallback(
    async (priceOptionId: string) => {
      if (busy.current || !token.current) return;
      busy.current = true;
      lastOption.current = priceOptionId;
      setError(null);
      setNotice(null);
      setPhase("working");
      try {
        let order;
        try {
          order = await storeApi.yoga.enrol(priceOptionId, token.current);
        } catch (err) {
          if (apiStatus(err) === 404) {
            // Payments are not switched on (or the option is gone): the API is the judge.
            setPhase("soon");
            return;
          }
          setError(enrolErrorText(err));
          setPhase("idle");
          return;
        }
        let outcome;
        try {
          outcome = await openRazorpay({
            keyId: order.keyId,
            orderId: order.razorpayOrderId,
            amount: order.amount,
            currency: order.currency,
            name: site.name,
            description: order.courseTitle,
            themeColor: "#3c6b22",
          });
        } catch {
          // The window never opened, so nothing was paid.
          setError(yogaLearn.errors.windowFailed);
          setPhase("idle");
          return;
        }
        if (outcome.status === "unavailable") {
          setError(yogaLearn.errors.gateway);
          setPhase("idle");
          return;
        }
        if (outcome.status === "dismissed") {
          // A UPI payment can still be approved after the window is closed: look before offering the buttons again.
          setPhase("checking");
          let reads = 0;
          for (const wait of DISMISS_CHECKS) {
            await new Promise((res) => setTimeout(res, wait));
            if (!alive.current) return;
            try {
              const c = token.current ? await storeApi.yoga.myCourse(courseSlug, token.current) : null;
              if (c) reads += 1;
              if (c?.enrolment?.usable) {
                await loadCourse();
                return;
              }
            } catch {
              /* check again at the next time */
            }
          }
          setNotice(reads > 0 ? yogaLearn.noPaymentSeen : yogaLearn.paymentCheckFailed);
          setPhase("idle");
          return;
        }
        // From here on the customer may have been charged: no "not charged" wording, no way to pay again.
        await afterPayment(order, outcome.payment);
      } finally {
        busy.current = false;
      }
    },
    [afterPayment, setPhase, courseSlug, loadCourse],
  );

  if (priceOptions.length === 0) return null;

  if (!ready) {
    return <div aria-hidden className="h-12 w-48 rounded-full bg-forest-900/10 motion-safe:animate-pulse" />;
  }

  if (phase === "soon" || (!paymentsOn && !isBusy(phase))) {
    return (
      <p role="status" className="inline-flex min-h-12 items-center rounded-full border border-forest-900/30 px-6 text-sm font-medium text-forest-900">
        {yogaLearn.paymentsSoon}
      </p>
    );
  }

  if (!signedIn) {
    // The return path is this page's own path, never taken from the address bar's query.
    return (
      <Link href={`${LOGIN_PATH}?next=${encodeURIComponent(pathname)}`} className={buttonClass}>
        {yogaLearn.signInToEnrol}
      </Link>
    );
  }

  const paid = !["idle", "working", "checking"].includes(phase);
  const locked = isBusy(phase);

  return (
    <div>
      {!(phase === "confirmed" || phase === "paidFailed") && (
        <ul className={cn("grid gap-3", priceOptions.length > 1 && "sm:grid-cols-2")}>
          {priceOptions.map((o) => (
            <li key={o.id} className="flex flex-col gap-2">
              <span className="text-sm font-medium text-ink-soft">{o.label}</span>
              <button type="button" className={buttonClass} disabled={locked} onClick={() => void start(o.id)}>
                {phase === "working"
                  ? yogaLearn.enrolling
                  : `${renew ? yogaLearn.renew : yogaLearn.enrol}: ${formatYogaPrice(o.amount, o.accessDays)}`}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite" className="mt-3 space-y-2 text-[15px]">
        {phase === "checking" && <p className="text-ink-soft">{yogaLearn.checkingPayment}</p>}
        {notice && <p className="text-forest-900">{notice}</p>}
        {phase === "confirming" && <p className="text-ink-soft">{yogaLearn.confirming}</p>}
        {phase === "slow" && <p className="text-forest-900">{yogaLearn.stillConfirming}</p>}
        {phase === "slowStopped" && <p className="text-forest-900">{yogaLearn.stillConfirmingStopped}</p>}
        {phase === "confirmed" && (
          <p className="text-forest-900">
            {yogaLearn.paidLoading}{" "}
            <button type="button" className="min-h-11 cursor-pointer font-medium underline underline-offset-4" onClick={() => void loadCourse()}>
              {yogaLearn.retry}
            </button>
          </p>
        )}
        {phase === "paidFailed" && <p role="alert" className="text-red-800">{yogaLearn.paidFailed}</p>}
        {paid && reference && (phase === "paidFailed" || phase === "slow" || phase === "slowStopped") && (
          <p className="text-ink-soft">{yogaLearn.paymentRef(reference)}</p>
        )}
        {error && (
          <p role="alert" className="text-red-800">
            {error}{" "}
            <button
              type="button"
              className="min-h-11 cursor-pointer font-medium underline underline-offset-4"
              onClick={() => lastOption.current && void start(lastOption.current)}
            >
              {yogaLearn.retry}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
