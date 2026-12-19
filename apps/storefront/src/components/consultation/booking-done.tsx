"use client";

import { useEffect, useRef } from "react";
import { CalendarCheck, CircleCheck, CreditCard, MapPin } from "lucide-react";
import { consultationCopy, ONLINE_LOCATION } from "@/content/consultation";
import { formatInr } from "@/components/store/cart/money";
import { CtaLink } from "@/components/ui/cta-link";
import { emailCopyShown, formatBookingDate } from "@/lib/consultation";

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
}: {
  name: string;
  location: string;
  preferredDate: string;
  payment: DonePayment;
  /** As typed in the form; empty when not given. */
  email: string;
  /** The server answered OK for this booking (not "we are confirming it"), so its messages are on their way. */
  confirmed: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const firstName = name.trim().split(/\s+/)[0] ?? name;
  const paymentText =
    payment.kind === "paid"
      ? copy.paid(formatInr(payment.amount))
      : payment.kind === "confirming"
        ? copy.confirming
        : payment.kind === "check"
          ? copy.check
          : location === ONLINE_LOCATION
          ? copy.payLaterOnline
          : copy.payLaterClinic;

  return (
    <div className="rounded-[1.75rem] border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-8">
      <CircleCheck aria-hidden strokeWidth={1.5} className="size-10 text-gold-700" />
      <h2
        ref={heading}
        tabIndex={-1}
        className="mt-4 font-display text-2xl font-semibold text-forest-900 outline-none sm:text-3xl"
      >
        {copy.title(firstName)}
      </h2>
      <dl className="mt-6 grid gap-4 sm:grid-cols-3">
        <Detail icon={<MapPin aria-hidden strokeWidth={1.75} className="size-5" />} term={copy.where} value={location} />
        <Detail
          icon={<CalendarCheck aria-hidden strokeWidth={1.75} className="size-5" />}
          term={copy.when}
          value={formatBookingDate(preferredDate)}
        />
        <Detail icon={<CreditCard aria-hidden strokeWidth={1.75} className="size-5" />} term={copy.payment} value={paymentText} />
      </dl>
      <p className="mt-6 leading-relaxed text-forest-950">{copy.next}</p>
      {emailCopyShown({ email, confirmed }) && (
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{copy.email}</p>
      )}
      <CtaLink href="/" variant="outline" arrow={false} className="mt-6">
        {copy.home}
      </CtaLink>
    </div>
  );
}

function Detail({ icon, term, value }: { icon: React.ReactNode; term: string; value: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-sage-100/50 p-4">
      <span className="mt-0.5 text-gold-700">{icon}</span>
      <div>
        <dt className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">{term}</dt>
        <dd className="mt-1 font-medium text-forest-950">{value}</dd>
      </div>
    </div>
  );
}
