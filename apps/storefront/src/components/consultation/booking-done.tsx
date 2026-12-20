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
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  // Back to the home page by itself after a short countdown, unless the patient chooses to stay. Not when the
  // payment still needs reading about ("we are confirming it", "our team will check it"), nor with the menu's
  // thank-you to read.
  const router = useRouter();
  const auto = (payment.kind === "paid" || payment.kind === "later") && thanks.length === 0 && !heardRef;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(auto ? REDIRECT_SECONDS : null);
  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft <= 0) {
      router.push("/");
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
      className="flex flex-col items-center rounded-[1.75rem] border border-forest-900/10 bg-white/75 px-6 py-10 text-center shadow-soft sm:px-10 sm:py-14"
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
      <p className="mt-3 max-w-xl leading-relaxed text-forest-950">{copy.next}</p>
      {emailCopyShown({ email, confirmed }) && (
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-soft">{copy.email}</p>
      )}
      <dl className="mt-8 grid w-full max-w-3xl gap-4 sm:grid-cols-3">
        <Detail icon={<MapPin aria-hidden strokeWidth={1.75} className="size-5" />} term={copy.where} value={location} />
        <Detail
          icon={<CalendarCheck aria-hidden strokeWidth={1.75} className="size-5" />}
          term={copy.when}
          value={formatBookingDate(preferredDate)}
        />
        <Detail icon={<CreditCard aria-hidden strokeWidth={1.75} className="size-5" />} term={copy.payment} value={paymentText} />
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
      {heardRef && <HeardQuestion bookingRef={heardRef} />}
      <CtaLink href="/" variant="outline" arrow={false} className="mt-8">
        {copy.home}
      </CtaLink>
      {secondsLeft !== null && (
        <p className="mt-3 text-sm text-ink-soft">
          {copy.redirect(Math.max(secondsLeft, 0))}{" "}
          <button
            type="button"
            onClick={() => setSecondsLeft(null)}
            className="inline-flex min-h-11 cursor-pointer items-center font-medium text-gold-700 underline underline-offset-2 hover:text-forest-950"
          >
            {copy.stay}
          </button>
        </p>
      )}
    </div>
  );
}

function Detail({ icon, term, value }: { icon: React.ReactNode; term: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-sage-100/50 p-4">
      <span className="text-gold-700">{icon}</span>
      <div>
        <dt className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">{term}</dt>
        <dd className="mt-1 font-medium text-forest-950">{value}</dd>
      </div>
    </div>
  );
}

const heard = consultationCopy.heard;

/**
 * "How did you hear about us?", one optional tap. The answer is saved in the background and the choice is thanked at
 * once: it is not worth an error to the patient.
 */
function HeardQuestion({ bookingRef }: { bookingRef: ConsultationLink }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const labelId = "heard-question";
  function choose(answer: string) {
    if (chosen) return;
    setChosen(answer);
    storeApi.consultation.heard({ ...bookingRef, heard: answer }).catch(() => {});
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
