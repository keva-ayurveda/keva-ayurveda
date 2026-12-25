/*
 * Keva's own journey events for PostHog, on top of the shop, sign-in and booking events that
 * `@store/analytics` already sends. They cover the flows only this site has: yoga enrolment, paying for a
 * consultation, the chat, order tracking, the franchise form, the disease and course search boxes.
 *
 * What may be sent (platform plan, 04 §10): an event name and non-health properties only. So no search text,
 * no disease, speciality, course or doctor name, no contact detail, no order number. Every event and each of
 * its properties is listed in `JourneyEvents`; anything else fails the typecheck.
 *
 * Consent is PostHog's own: the loader starts it opted out and cookieless (`posthogCookieless`), and the
 * cookie banner opts in. Nothing is sent where PostHog is not loaded (local development, preview hosts).
 */

import { useEffect } from "react";

type PaymentStop = "dismissed" | "declined" | "window_unavailable";

export type JourneyEvents = {
  /* yoga: the enrol button → details form → payment → access */
  yoga_enrol_opened: { amount?: number };
  yoga_enrol_submitted: Record<string, never>;
  yoga_payment_opened: { amount: number };
  yoga_payment_abandoned: { reason: PaymentStop };
  yoga_enrolled: { via: "payment" | "already_enrolled" | "late_confirmation" };
  yoga_enrol_failed: { reason: "form_rejected" | "payments_off" | "paid_not_confirmed" | "confirmation_timed_out" };
  yoga_course_search_used: { result_count: number };

  /* consultation: the booking form's payment step (opening, sending and failing are appointment_* events) */
  consultation_payment_started: { amount: number };
  consultation_payment_succeeded: { amount: number };
  consultation_payment_unconfirmed: { amount: number };
  consultation_payment_abandoned: { reason: PaymentStop };
  consultation_booked_without_payment: { had_payment_attempt: boolean };

  /* chat widget */
  chat_opened: Record<string, never>;
  chat_reply_sent: { turn: number; kind: "option" | "typed" | "contact" };

  /* order tracking page */
  order_track_submitted: { prefilled: boolean };
  order_track_result: { found: boolean };

  /* franchise application */
  franchise_application_submitted: Record<string, never>;
  franchise_application_failed: { reason: "fix_fields" | "invalid" | "unavailable" };

  /* disease list search */
  disease_search_used: { result_count: number };

  /* account and consent */
  account_signed_out: Record<string, never>;
  cookie_choice_made: { analytics: boolean };
};

type Capture = (event: string, properties?: Record<string, unknown>) => void;
type Pending = [event: string, properties: Record<string, unknown>];

const MAX_HELD = 50;
const RETRY_MS = 1000;
const GIVE_UP_AFTER = 30; // seconds: PostHog loads within a few; after this it is not coming (blocked, or not a live host)

let held: Pending[] = [];
let retries = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** posthog-js once it has been initialised; the stub object that exists before that has no working `capture`. */
function ready(): Capture | null {
  const ph = (window as unknown as { posthog?: { capture?: Capture; __loaded?: boolean } }).posthog;
  return ph?.__loaded && typeof ph.capture === "function" ? ph.capture.bind(ph) : null;
}

function drain(): void {
  timer = undefined;
  const capture = ready();
  if (capture) {
    for (const [event, properties] of held) capture(event, properties);
    held = [];
    return;
  }
  retries += 1;
  if (retries >= GIVE_UP_AFTER) held = [];
  else if (held.length) timer = setTimeout(drain, RETRY_MS);
}

/** Send one journey event. Safe to call anywhere in the browser; never throws. */
export function track<E extends keyof JourneyEvents>(event: E, properties: JourneyEvents[E]): void {
  if (typeof window === "undefined") return;
  // One task later, as @store/analytics does, so a page's own pageview is captured before its events.
  setTimeout(() => {
    try {
      const capture = ready();
      if (capture) return capture(event, properties);
      if (retries >= GIVE_UP_AFTER || held.length >= MAX_HELD) return;
      held.push([event, properties]);
      timer ??= setTimeout(drain, RETRY_MS);
    } catch {
      /* analytics must never break a page */
    }
  }, 0);
}

/**
 * A search box that filters in the browser: one event each time the visitor stops typing, carrying only how
 * many results they were left with. The text itself is never sent (it can name a health concern).
 */
export function useSearchTracked(event: "disease_search_used" | "yoga_course_search_used", query: string, resultCount: number): void {
  const active = query.trim() !== "";
  useEffect(() => {
    if (!active) return;
    const settle = setTimeout(() => track(event, { result_count: resultCount }), 1200);
    return () => clearTimeout(settle);
  }, [event, active, query, resultCount]);
}

/** paise → rupees, for `amount` properties. */
export const rupees = (paise: number): number => Math.round(paise) / 100;
