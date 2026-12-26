"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Check, CreditCard, MapPin } from "lucide-react";
import { consultationCopy } from "@/content/consultation";
import { formatInr } from "@/components/store/cart/money";
import { CtaLink } from "@/components/ui/cta-link";
import { emailCopyShown, formatBookingDate } from "@/lib/consultation";
import { RichText } from "@/components/chat/chat-message";
import type { ConsultationLink } from "@store/storefront-kit";
import { storeApi } from "@/lib/store";
import { cn } from "@/lib/cn";

const copy = consultationCopy.done;

/**
 * paid: verified. confirming: the window reported success but `verify` could not finish (offline, rate limited,
 * not yet captured); the webhook confirms it. check: `verify` refused it (signature or amount); staff look at it.
 */
export type DonePayment =
  | { kind: "paid"; amount: number }
  | { kind: "confirming" }
  | { kind: "check" }
  | { kind: "later" };

const REDIRECT_SECONDS = 5;

/**
 * The confirmation shown in place of the form once the booking is saved. Nothing goes into the URL. Focus moves to
 * the heading so a screen reader announces it. Shows clinic, date and payment; never the concern or the note.
 */
export function BookingDone({
  name,
  location,
  preferredDate,
  payment,
  email,
  confirmed,
  thanks = [],
  heardRef = null,
  onLeave,
  onFinish,
}: {
  name: string;
  location: string;
  preferredDate: string;
  payment: DonePayment;
  /** As typed in the form; empty when not given. */
  email: string;
  /** The server answered OK for this booking (not "we are confirming it"), so its messages are on their way. */
  confirmed: boolean;
  /** A chat booking's link: the menu's thank-you texts, shown under the details. */
  thanks?: readonly string[];
  /** The booking to ask "How did you hear about us?" for; null to ask nothing. */
  heardRef?: ConsultationLink | null;
  /** Called once the confirmation is no longer on screen (navigated away), so the page can start afresh. */
  onLeave?: () => void;
  /** In the side panel: close it (the countdown and the button) instead of going to the home page. */
  onFinish?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  // Leaving the page hides this screen without unmounting it (cacheComponents). The reset waits one tick so that
  // React's development double mount, which runs the cleanup and mounts again at once, cancels it.
  const leaveRef = useRef(onLeave);
  useEffect(() => {
    leaveRef.current = onLeave;
  });
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(leaveTimer.current);
    return () => {
      leaveTimer.current = setTimeout(() => leaveRef.current?.(), 0);
    };
  }, []);

  // Back to the home page by itself after a short countdown, unless the patient chooses to stay. Not when the
  // payment still needs reading about ("we are confirming it", "our team will check it"), nor with the menu's
  // thank-you to read. With "How did you hear about us?" on screen it starts once an answer is chosen (Keva, 25 Dec
  // 2026); without the question, at once.
  const router = useRouter();
  const finishRef = useRef(onFinish);
  useEffect(() => {
    finishRef.current = onFinish;
  });
  const auto = (payment.kind === "paid" || payment.kind === "later") && thanks.length === 0;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(auto && !heardRef ? REDIRECT_SECONDS : null);
  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft <= 0) {
      if (finishRef.current) finishRef.current();
      else router.push("/");
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((n) => (n === null ? n : n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, router]);

  const firstName = name.trim().split(/\s+/)[0] ?? name;
  const paymentText =
    payment.kind === "paid"
      ? copy.paid(formatInr(payment.amount))
      : payment.kind === "confirming"
        ? copy.confirming
        : payment.kind === "check"
          ? copy.check
          : copy.payLaterClinic;

  return (
    <div
      data-booking-done
      className={cn(
        "flex flex-col items-center text-center",
        onFinish
          ? "py-6"
          : "rounded-[1.75rem] border border-forest-900/10 bg-white/75 px-6 py-10 shadow-soft sm:px-10 sm:py-14",
      )}
    >
      <span className="flex size-24 items-center justify-center rounded-full bg-sage-100 text-gold-700 sm:size-28">
        <Check aria-hidden strokeWidth={2} className="size-12 sm:size-14" />
      </span>
      <h2
        ref={heading}
        tabIndex={-1}
        className="mt-6 max-w-2xl text-balance font-display text-2xl font-semibold text-forest-900 outline-none sm:text-3xl"
      >
        {copy.title(firstName)}
      </h2>
      {/* One line on wide screens: what happens next, and the email copy when one is on its way. */}
      <p className={cn("mt-3 max-w-xl leading-relaxed text-forest-950", !onFinish && "lg:max-w-none lg:whitespace-nowrap")}>
        {copy.next}
        {emailCopyShown({ email, confirmed }) && <> {copy.email}</>}
      </p>
      <dl className="mt-7 flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-10 sm:gap-y-3">
        <Detail icon={<MapPin aria-hidden strokeWidth={1.75} className="size-[1.125rem]" />} term={copy.where} value={location} />
        <Detail
          icon={<CalendarCheck aria-hidden strokeWidth={1.75} className="size-[1.125rem]" />}
          term={copy.when}
          value={formatBookingDate(preferredDate)}
        />
        {/* Only a payment that needs the patient's attention; "Pay at the clinic" and "Paid" are left out (Keva, 25 Dec 2026). */}
        {(payment.kind === "confirming" || payment.kind === "check") && (
          <Detail icon={<CreditCard aria-hidden strokeWidth={1.75} className="size-[1.125rem]" />} term={copy.payment} value={paymentText} />
        )}
      </dl>
      {thanks.length > 0 && (
        <div className="mt-6 w-full max-w-3xl space-y-3 rounded-2xl border border-forest-900/10 bg-white px-5 py-4 text-left leading-relaxed break-words whitespace-pre-line text-forest-950 sm:px-6">
          {thanks.map((text, i) => (
            <p key={i}>
              <RichText text={text} />
            </p>
          ))}
        </div>
      )}
      {heardRef && (
        <HeardQuestion bookingRef={heardRef} onAnswered={() => auto && setSecondsLeft(REDIRECT_SECONDS)} />
      )}
      {onFinish ? (
        <button
          type="button"
          onClick={onFinish}
          className="mt-8 inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-forest-900/25 px-7 text-base font-semibold text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage"
        >
          {copy.close}
        </button>
      ) : (
        <CtaLink href="/" variant="outline" arrow={false} className="mt-8">
          {copy.home}
        </CtaLink>
      )}
      {secondsLeft !== null && (
        <p className="mt-3 text-sm text-ink-soft">
          {(onFinish ? copy.closing : copy.redirect)(Math.max(secondsLeft, 0))}{" "}
          <button
            type="button"
            onClick={() => setSecondsLeft(null)}
            className="inline-flex min-h-11 cursor-pointer items-center font-medium text-gold-700 underline underline-offset-2 hover:text-forest-950"
          >
            {onFinish ? copy.keepOpen : copy.stay}
          </button>
        </p>
      )}
    </div>
  );
}

/** One line of the booking summary: the icon says what it is, so the label is for screen readers only. */
function Detail({ icon, term, value }: { icon: React.ReactNode; term: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0 text-forest-700">{icon}</span>
      <dt className="sr-only">{term}</dt>
      <dd className="font-medium leading-snug break-words text-forest-950">{value}</dd>
    </div>
  );
}

const heard = consultationCopy.heard;

/**
 * "How did you hear about us?", one optional tap. The answer is saved in the background and the choice is thanked at
 * once: it is not worth an error to the patient.
 */
function HeardQuestion({ bookingRef, onAnswered }: { bookingRef: ConsultationLink; onAnswered?: () => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const labelId = "heard-question";
  function choose(answer: string) {
    if (chosen) return;
    setChosen(answer);
    storeApi.consultation.heard({ ...bookingRef, heard: answer }).catch(() => {});
    onAnswered?.();
  }
  return (
    <div className="mt-8 w-full max-w-3xl border-t border-forest-900/10 pt-6">
      <p id={labelId} className="font-medium text-forest-900">
        {heard.question}
      </p>
      {chosen ? (
        <p role="status" className="mt-3 text-sm text-ink-soft">
          {heard.thanks}
        </p>
      ) : (
        <div role="group" aria-labelledby={labelId} className="mt-3 flex flex-wrap justify-center gap-2">
          {heard.options.map((answer) => (
            <button
              key={answer}
              type="button"
              onClick={() => choose(answer)}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-forest-900/20 bg-white px-5 text-sm font-medium text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700"
            >
              {answer}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
