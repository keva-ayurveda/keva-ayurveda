"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CircleAlert } from "lucide-react";
import type { MyConsultation } from "@store/storefront-kit";
import { formatInr } from "@/components/store/cart/money";
import { formatWhen } from "@/components/store/checkout/order-status";
import { consultationCopy, VISIT_TYPES } from "@/content/consultation";
import { bookingHref } from "@/content/site";
import { cn } from "@/lib/cn";
import { formatBookingDate } from "@/lib/consultation";
import { storeApi } from "@/lib/store";

const copy = consultationCopy.mine;

type Load = { state: "loading" } | { state: "ready"; data: MyConsultation[] } | { state: "error" };

const STATUS_TONE: Record<string, string> = {
  new: "bg-cream text-forest-950",
  confirmed: "bg-sage text-forest-950",
  completed: "bg-sage-100 text-forest-950",
  no_show: "bg-destructive/10 text-destructive",
  cancelled: "bg-destructive/10 text-destructive",
};

/** Empty for an appointment that has no payment state (WhatsApp, the chat, the old enquiry form). */
function paymentText(a: MyConsultation): string {
  if (a.payment === null) return "";
  if (a.payment === "paid") return a.amount !== undefined ? copy.paid(formatInr(a.amount)) : copy.paidPlain;
  if (a.payment === "refunded") return copy.refunded;
  if (a.payment === "offered") return copy.notPaidYet;
  return copy.payAtClinic;
}

/**
 * "Your appointments" on the account page (client module, see CONSULTATION.md), newest first: bookings made on
 * /book-consultation while signed in and WhatsApp bookings from the account's verified number, in full; other
 * appointments with the account's verified email or phone, without the concern (the API decides which).
 */
export function MyAppointments({ accessToken }: { accessToken: string | null }) {
  const [list, setList] = useState<Load>({ state: "loading" });

  useEffect(() => {
    if (!accessToken) return;
    let alive = true;
    storeApi.consultation
      .mine(accessToken)
      .then((data) => alive && setList({ state: "ready", data }))
      .catch(() => alive && setList({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [accessToken]);

  return (
    <section
      aria-labelledby="appointments-title"
      className="rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7"
    >
      <h2 id="appointments-title" className="flex items-center gap-2 font-display text-xl text-forest-950">
        <CalendarCheck aria-hidden className="size-5 text-gold-700" />
        {copy.title}
      </h2>

      {list.state === "loading" && (
        <div aria-busy="true" className="mt-4 space-y-3">
          <div className="h-14 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
          <div className="h-14 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
        </div>
      )}

      {list.state === "error" && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-3.5 text-sm text-destructive"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {copy.error}
        </p>
      )}

      {list.state === "ready" &&
        (list.data.length === 0 ? (
          <p className="mt-4 text-sm leading-relaxed text-ink-soft">
            {copy.empty}{" "}
            <Link
              href={`${bookingHref}?from=account`}
              className="font-medium text-gold-700 underline-offset-4 hover:underline"
            >
              {copy.book}
            </Link>
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-forest-900/10">
            {list.data.map((a) => {
              const visit = VISIT_TYPES.find((t) => t.value === a.visitType)?.label;
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold text-forest-950">{a.location || copy.noClinic}</p>
                    <p className="mt-0.5 text-sm text-ink-soft">
                      {a.confirmedFor
                        ? copy.confirmedFor(formatWhen(a.confirmedFor))
                        : a.preferredDate
                          ? copy.preferred(formatBookingDate(a.preferredDate))
                          : ""}
                    </p>
                    {(visit || a.concern) && (
                      <p className="mt-0.5 text-sm text-ink-soft">{[visit, a.concern].filter(Boolean).join(" · ")}</p>
                    )}
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold",
                      STATUS_TONE[a.status] ?? STATUS_TONE.new,
                    )}
                  >
                    {copy.status[a.status as keyof typeof copy.status] ?? copy.status.new}
                  </span>
                  {paymentText(a) && <span className="text-sm font-semibold text-forest-950">{paymentText(a)}</span>}
                </li>
              );
            })}
          </ul>
        ))}
    </section>
  );
}
