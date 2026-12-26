"use client";

import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { useSearchParams } from "next/navigation";
import { CircleAlert, ExternalLink, Loader2, Search, Truck } from "lucide-react";
import { checkEmailOrPhone, checkOrderNumber, INPUT_ATTRS, VALIDATION_MESSAGES } from "@store/core";
import type { ApiError, TrackingResult } from "@store/storefront-kit";
import { track } from "@/lib/journey";
import { storeApi } from "@/lib/store";
import { site, tel } from "@/content/site";
import { cn } from "@/lib/cn";
import { formatInr } from "@/components/store/cart/money";
import { OrderItems } from "./order-items";
import { customerEvents, formatWhen, orderPhase, PHASE_LABEL, PHASE_TONE, type OrderPhase } from "./order-status";
import { readStashedOrder } from "./order-stash";
import { OrderTimeline } from "./order-timeline";

type State =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "found"; order: TrackingResult }
  | { state: "error"; message: string };

type FieldErrors = { number?: string; contact?: string };

const input =
  "h-12 w-full rounded-xl border border-forest-900/20 bg-white/80 px-4 text-base text-forest-950 placeholder:text-ink-soft/60 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive";

const OFF_PATH: Partial<Record<OrderPhase, string>> = {
  cancelled: "This order was cancelled. If you paid for it, the refund goes back to your original payment method.",
  payment_failed: "The payment for this order didn’t go through, so it wasn’t placed.",
  returned: "The courier couldn’t deliver this order and it has come back to us. We’ll be in touch, or call us to arrange delivery again.",
  delivery_failed: "The courier couldn’t complete the delivery. They usually try again; call us if you’d like to arrange a time.",
};

function errorMessage(err: unknown): string {
  const status = (err as Partial<ApiError>)?.status;
  if (status === 404)
    return "We couldn’t find an order with that number and contact. Check both, and use the email or mobile number you gave at checkout.";
  if (status === 429) return "Too many lookups in a short time. Please wait a minute and try again.";
  if (!status) return "We couldn’t connect. Please check your internet connection and try again.";
  return "We couldn’t look up the order just now. Please try again in a moment.";
}

/**
 * Guest order tracking: order number plus the email or mobile used at checkout (`/v1/track`).
 * `?number=` pre-fills the number; the contact is never put in the URL. If this tab placed the
 * order, the contact is filled in from the checkout hand-off and the lookup runs straight away.
 */
export function TrackView() {
  use(browser("Order tracking pre-fills from this tab's checkout hand-off in sessionStorage."));

  const search = useSearchParams();
  const initialNumber = (search.get("number") ?? "").trim();
  const [number, setNumber] = useState(initialNumber);
  const [contact, setContact] = useState(() => (initialNumber ? (readStashedOrder(initialNumber)?.email ?? "") : ""));
  const [result, setResult] = useState<State>(() => (initialNumber && contact ? { state: "loading" } : { state: "idle" }));
  const [query, setQuery] = useState(() => (initialNumber && contact ? { number: initialNumber, contact, n: 0 } : null));
  /** What is wrong with a typed field (the shared rules in @store/core, which /v1/track applies too). */
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (!query) return;
    let alive = true;
    storeApi.orders
      .track(query.number, query.contact)
      .then((order) => {
        track("order_track_result", { found: true });
        if (alive) setResult({ state: "found", order });
      })
      .catch((err: unknown) => {
        track("order_track_result", { found: false });
        if (alive) setResult({ state: "error", message: errorMessage(err) });
      });
    return () => {
      alive = false;
    };
  }, [query]);

  const order = result.state === "found" ? result.order : null;
  const phase = order ? orderPhase(order) : null;
  const events = order ? customerEvents(order) : [];

  return (
    <div>
      <form
        className="grid gap-4 rounded-3xl border border-forest-900/10 bg-card/80 p-5 shadow-soft sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          const n = number.trim().toUpperCase();
          const c = contact.trim();
          const found: FieldErrors = {};
          const numberProblem = checkOrderNumber(n);
          if (numberProblem) found.number = numberProblem === VALIDATION_MESSAGES.required ? "Enter your order number." : numberProblem;
          const contactProblem = checkEmailOrPhone(c);
          if (contactProblem)
            found.contact =
              contactProblem === VALIDATION_MESSAGES.required ? "Enter the email or mobile number you used at checkout." : contactProblem;
          setFieldErrors(found);
          if (found.number || found.contact) {
            // Nothing is sent: the message sits under the field, and the first one that needs fixing takes focus.
            setResult({ state: "idle" });
            document.getElementById(found.number ? "track-number" : "track-contact")?.focus();
            return;
          }
          track("order_track_submitted", { prefilled: initialNumber !== "" && n === initialNumber.toUpperCase() });
          setResult({ state: "loading" });
          setQuery((q) => ({ number: n, contact: c, n: (q?.n ?? 0) + 1 }));
        }}
      >
        <div>
          <label htmlFor="track-number" className="mb-1.5 block text-sm font-medium text-forest-950">
            Order number
          </label>
          <input
            {...INPUT_ATTRS.orderNumber}
            id="track-number"
            value={number}
            onChange={(e) => {
              setNumber(e.target.value);
              setFieldErrors((f) => (f.number ? { ...f, number: undefined } : f));
            }}
            required
            aria-invalid={!!fieldErrors.number || undefined}
            aria-describedby={fieldErrors.number ? "track-number-error track-number-hint" : "track-number-hint"}
            className={cn(input, "uppercase placeholder:normal-case")}
          />
          {fieldErrors.number && (
            <p id="track-number-error" className="mt-1.5 text-sm text-destructive">
              {fieldErrors.number}
            </p>
          )}
          <p id="track-number-hint" className="mt-1.5 text-xs text-ink-soft">
            In your order confirmation email.
          </p>
        </div>
        <div>
          <label htmlFor="track-contact" className="mb-1.5 block text-sm font-medium text-forest-950">
            Email or mobile number
          </label>
          <input
            id="track-contact"
            type="text"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            value={contact}
            onChange={(e) => {
              setContact(e.target.value);
              setFieldErrors((f) => (f.contact ? { ...f, contact: undefined } : f));
            }}
            required
            aria-invalid={!!fieldErrors.contact || undefined}
            aria-describedby={fieldErrors.contact ? "track-contact-error track-contact-hint" : "track-contact-hint"}
            className={input}
          />
          {fieldErrors.contact && (
            <p id="track-contact-error" className="mt-1.5 text-sm text-destructive">
              {fieldErrors.contact}
            </p>
          )}
          <p id="track-contact-hint" className="mt-1.5 text-xs text-ink-soft">
            The one you used at checkout.
          </p>
        </div>
        <button
          type="submit"
          disabled={result.state === "loading"}
          className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-900 px-7 font-semibold text-ivory transition-colors hover:bg-forest-800 disabled:cursor-wait disabled:opacity-80 sm:mb-[1.375rem]"
        >
          {result.state === "loading" ? (
            <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <Search aria-hidden className="size-4" />
          )}
          {result.state === "loading" ? "Looking up…" : "Track order"}
        </button>
      </form>

      <p
        role="alert"
        className={cn(
          "mt-4 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive",
          result.state !== "error" && "hidden",
        )}
      >
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {result.state === "error" ? result.message : ""}
      </p>

      {result.state === "loading" && (
        <div className="mt-6 space-y-4" aria-busy="true" aria-label="Looking up your order">
          <div className="h-24 animate-pulse rounded-3xl bg-cream motion-reduce:animate-none" />
          <div className="h-40 animate-pulse rounded-3xl bg-cream motion-reduce:animate-none" />
        </div>
      )}

      {order && phase && (
        <div aria-live="polite" className="mt-6 grid gap-6">
          <section
            aria-labelledby="track-order-title"
            className="rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 id="track-order-title" className="font-display text-2xl text-forest-950">
                  Order {order.orderNumber}
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Placed {formatWhen(order.placedAt ?? order.createdAt)} ·{" "}
                  {order.paymentMethod === "cod" ? "Cash on Delivery" : "Paid online"} · {formatInr(order.totalAmount)}
                </p>
              </div>
              <span className={cn("rounded-full px-3.5 py-1.5 text-sm font-semibold", PHASE_TONE[phase])}>
                {PHASE_LABEL[phase]}
              </span>
            </div>

            <div className="mt-7">
              {OFF_PATH[phase] ? (
                <p className="rounded-2xl bg-cream/70 p-4 text-sm leading-relaxed text-forest-900">
                  {OFF_PATH[phase]} Questions? Call{" "}
                  <a href={tel(site.phone.consult)} className="font-medium underline underline-offset-2">
                    {site.phone.consult}
                  </a>
                  .
                </p>
              ) : (
                <OrderTimeline order={order} />
              )}
            </div>

            {order.fulfillment?.trackingNumber && (
              <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-sage-100/60 p-4 text-sm">
                <p className="flex items-center gap-2 text-forest-950">
                  <Truck aria-hidden className="size-4 text-gold-700" />
                  {order.fulfillment.carrier ?? "Courier"} · AWB{" "}
                  <span className="font-semibold tracking-wide">{order.fulfillment.trackingNumber}</span>
                </p>
                {order.fulfillment.trackingUrl && (
                  <a
                    href={order.fulfillment.trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-gold-700 underline-offset-4 hover:underline"
                  >
                    Track with the courier
                    <ExternalLink aria-hidden className="size-4" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </div>
            )}

            {order.paymentMethod === "cod" && order.codAmount > 0 && phase !== "delivered" && phase !== "awaiting_payment" && !OFF_PATH[phase] && (
              <p className="mt-5 text-sm text-ink-soft">
                Please keep <b className="font-semibold text-forest-950">{formatInr(order.codAmount)}</b> ready in cash
                for the delivery.
              </p>
            )}
          </section>

          <section
            aria-labelledby="track-items-title"
            className="rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7"
          >
            <h2 id="track-items-title" className="mb-2 font-display text-xl text-forest-950">
              Items
            </h2>
            <OrderItems
              items={order.items.map((i, n) => ({
                key: `${n}`,
                title: i.productTitle,
                variant: i.variantTitle,
                quantity: i.quantity,
                total: i.totalAmount,
                image: i.imageUrl,
              }))}
            />
            {events.length > 0 && (
              <details className="group mt-4 border-t border-forest-900/10 pt-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-medium text-forest-950 [&::-webkit-details-marker]:hidden">
                  Order history
                  <span aria-hidden className="text-gold-700 transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <ol className="mt-2 grid gap-3 text-sm">
                  {events.map((e, i) => (
                    <li key={i} className="flex gap-4">
                      <span className="w-32 shrink-0 text-ink-soft">{formatWhen(e.at)}</span>
                      <span className="text-forest-950">{e.label}</span>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export function TrackSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading order tracking">
      <div className="h-40 animate-pulse rounded-3xl bg-cream/80 motion-reduce:animate-none sm:h-28" />
    </div>
  );
}
