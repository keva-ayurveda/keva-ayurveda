"use client";

import Link from "next/link";
import { use, useEffect, useState, type ReactNode } from "react";
import { browser } from "react-dom";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  CircleAlert,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  Search,
} from "lucide-react";
import { ecommerce } from "@store/analytics";
import { checkEmailOrPhone, VALIDATION_MESSAGES } from "@store/core";
import type { ApiError, TrackingResult } from "@store/storefront-kit";
import { storeApi } from "@/lib/store";
import { site, tel } from "@/content/site";
import { cn } from "@/lib/cn";
import { Container } from "@/components/ui/container";
import { formatInr } from "@/components/store/cart/money";
import { OrderItems, type OrderItemRow } from "./order-items";
import { orderPhase } from "./order-status";
import { claimPurchaseReport, readStashedOrder, type StashedOrder } from "./order-stash";
import { OrderTimeline } from "./order-timeline";

/** Poll gaps while a payment is being confirmed: quick at first, then patient. 8 calls ≈ 45s, under /v1/track's 10/min limit. */
const POLL_MS = [2500, 2500, 3000, 4000, 6000, 8000, 9000, 10000];

type Lookup =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "found"; order: TrackingResult; polling: boolean }
  | { state: "not_found" }
  | { state: "error" };

function Card({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7", className)}>
      {title && <h2 className="mb-4 font-display text-xl text-forest-950">{title}</h2>}
      {children}
    </section>
  );
}

function Step({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sage-100 text-gold-700">
        {icon}
      </span>
      <div className="pt-1">
        <p className="font-medium text-forest-950">{title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{children}</p>
      </div>
    </li>
  );
}

/**
 * The page a shopper lands on after paying (or placing a COD order). Browser-only: the order
 * details come from this tab's checkout hand-off, and the live status from `/v1/track`, which
 * needs the contact used at checkout. Opened anywhere else, it asks for that contact first.
 */
export function ConfirmationView() {
  use(browser("The order confirmation reads this tab's checkout hand-off from sessionStorage."));

  const params = useParams<{ orderNumber: string }>();
  const orderNumber = decodeURIComponent(params.orderNumber);
  const [stash] = useState<StashedOrder | null>(() => readStashedOrder(orderNumber));
  // `n` makes a re-submitted, identical contact look up again.
  const [query, setQuery] = useState({ contact: stash?.email ?? "", n: 0 });
  const contact = query.contact;
  // Order emails go to the checkout email. A lookup by mobile number doesn't tell us that address.
  const emailTarget = contact.includes("@") ? contact : "the email address you gave at checkout";
  const [typed, setTyped] = useState("");
  /** What is wrong with the typed contact (the shared rule in @store/core, which /v1/track applies too). */
  const [typedError, setTypedError] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: query.contact ? "loading" : "idle" });

  // The purchase conversion, exactly once per order, however often this page re-renders or reloads.
  useEffect(() => {
    const o = claimPurchaseReport(orderNumber);
    if (!o) return;
    ecommerce.orderPlaced({
      orderNumber: o.orderNumber,
      items: o.analytics.items,
      totalAmount: o.totalAmount,
      shippingAmount: o.shippingAmount,
      taxAmount: o.taxAmount,
      discountAmount: o.discountAmount,
      discountCode: o.analytics.discountCode,
      paymentMethod: o.paymentMethod,
    });
  }, [orderNumber]);

  // Live status. While a payment leg is outstanding, poll so "confirming" turns into "confirmed"
  // the moment the payment (or the Razorpay webhook) lands.
  useEffect(() => {
    if (!contact) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = (attempt: number) => {
      storeApi.orders
        .track(orderNumber, contact)
        .then((order) => {
          if (!alive) return;
          const waiting = order.paymentStatus === "pending" && attempt < POLL_MS.length;
          setLookup({ state: "found", order, polling: waiting });
          if (waiting) timer = setTimeout(() => run(attempt + 1), POLL_MS[attempt]);
        })
        .catch((err: unknown) => {
          if (!alive) return;
          const status = (err as Partial<ApiError>)?.status;
          if (status === 404) setLookup({ state: "not_found" });
          // Rate-limited or offline mid-poll: keep what we have rather than blanking the page.
          else setLookup((prev) => (prev.state === "found" ? { ...prev, polling: false } : { state: "error" }));
        });
    };
    run(0);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [orderNumber, contact, query.n]);

  const order = lookup.state === "found" ? lookup.order : null;
  const method = order?.paymentMethod ?? stash?.paymentMethod ?? "prepaid";
  const phase = order ? orderPhase(order) : null;
  const total = order?.totalAmount ?? stash?.totalAmount ?? 0;
  const dueOnDelivery = method === "cod" ? (order?.codAmount ?? (stash ? stash.totalAmount - stash.advanceAmount : 0)) : 0;
  const paidOnline = method === "cod" ? total - dueOnDelivery : total;

  const items: OrderItemRow[] = stash
    ? stash.lines.map((l) => ({ key: l.id, title: l.title, variant: l.variant, quantity: l.quantity, total: l.lineTotal, image: l.imagePath }))
    : (order?.items ?? []).map((i, n) => ({
        key: `${n}`,
        title: i.productTitle,
        variant: i.variantTitle,
        quantity: i.quantity,
        total: i.totalAmount,
        image: i.imageUrl,
      }));

  // No hand-off in this tab (another device, or storage blocked): ask who they are first.
  if (!contact || lookup.state === "not_found") {
    const contactMessage =
      typedError ||
      (lookup.state === "not_found" ? "We couldn’t find this order with that email or number. Please check it and try again." : "");
    return (
      <Container className="max-w-2xl py-11 sm:py-24">
        <p className="text-xs font-medium uppercase tracking-[0.22em] text-gold-700">Order {orderNumber}</p>
        <h1 className="mt-3 text-4xl text-forest-950 sm:text-5xl">See your order</h1>
        <p className="mt-4 text-ink-soft">
          Enter the email or mobile number you used at checkout to see the status of this order.
        </p>
        <form
          className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const value = typed.trim();
            const problem = checkEmailOrPhone(value);
            if (problem) {
              setTypedError(problem === VALIDATION_MESSAGES.required ? "Enter the email or mobile number you used at checkout." : problem);
              document.getElementById("confirm-contact")?.focus();
              return;
            }
            setTypedError("");
            setLookup({ state: "loading" });
            setQuery((q) => ({ contact: value, n: q.n + 1 }));
          }}
        >
          <div className="flex-1">
            <label htmlFor="confirm-contact" className="mb-1.5 block text-sm font-medium text-forest-950">
              Email or mobile number
            </label>
            <input
              id="confirm-contact"
              type="text"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                if (typedError) setTypedError("");
              }}
              required
              aria-invalid={!!contactMessage || undefined}
              aria-describedby={contactMessage ? "confirm-contact-error" : undefined}
              className="h-12 w-full rounded-xl border border-forest-900/20 bg-white/80 px-4 text-base text-forest-950 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-900 px-7 font-semibold text-ivory hover:bg-forest-800"
          >
            <Search aria-hidden className="size-4" />
            Show order
          </button>
        </form>
        <p id="confirm-contact-error" role="alert" className={cn("mt-3 text-sm text-destructive", !contactMessage && "sr-only")}>
          {contactMessage}
        </p>
      </Container>
    );
  }

  // The headline for each state. Until the lookup answers, the hand-off tells us what was placed.
  const awaiting = phase === "awaiting_payment" || (!order && method === "prepaid");
  const failed = phase === "cancelled" || phase === "payment_failed";
  const pollingNow = lookup.state === "loading" || (lookup.state === "found" && lookup.polling);
  const gaveUp = phase === "awaiting_payment" && lookup.state === "found" && !lookup.polling;

  let icon: ReactNode;
  let title: string;
  let lead: ReactNode;
  if (failed) {
    icon = <CircleAlert className="size-8" strokeWidth={1.6} />;
    title = "This order wasn’t completed";
    lead = (
      <>
        The payment didn’t go through, so this order was cancelled. If any amount was debited, please call us on{" "}
        <a href={tel(site.phone.consult)} className="font-medium text-forest-950 underline underline-offset-2">
          {site.phone.consult}
        </a>{" "}
        with your order number and we’ll sort it out.
      </>
    );
  } else if (awaiting && !stash) {
    icon = <CircleAlert className="size-8" strokeWidth={1.6} />;
    title = method === "cod" ? "Advance payment not received yet" : "Payment not received yet";
    lead = (
      <>
        We haven’t received the {method === "cod" ? "advance " : ""}payment for this order, so it isn’t confirmed. If you’ve
        just paid, this page will update in a moment. If you closed the payment window,{" "}
        <Link href="/checkout" className="font-medium text-forest-950 underline underline-offset-2">
          return to checkout
        </Link>{" "}
        to complete it.
      </>
    );
  } else if (awaiting && gaveUp) {
    icon = <Loader2 className="size-8" strokeWidth={1.6} />;
    title = "We’re still confirming your payment";
    lead = (
      <>
        This can take a few minutes. Please don’t pay again: if your payment went through, we’ll email{" "}
        <b className="font-medium text-forest-950">{emailTarget}</b> as soon as it’s confirmed.
      </>
    );
  } else if (awaiting) {
    icon = <Loader2 className="size-8 animate-spin motion-reduce:animate-none" strokeWidth={1.6} />;
    title = "Confirming your payment…";
    lead = "This usually takes a few seconds. Please keep this page open.";
  } else if (method === "cod") {
    icon = <CheckCircle2 className="size-8" strokeWidth={1.6} />;
    title = "Thank you, your order is placed";
    lead = (
      <>
        Please keep <b className="font-semibold text-forest-950">{formatInr(dueOnDelivery)}</b> ready in cash for the
        delivery.
      </>
    );
  } else {
    icon = <CheckCircle2 className="size-8" strokeWidth={1.6} />;
    title = "Thank you, your order is confirmed";
    lead = (
      <>
        We’ve received your payment of <b className="font-semibold text-forest-950">{formatInr(total)}</b>.
      </>
    );
  }

  return (
    <Container className="max-w-5xl pb-12 sm:pb-24 pt-8 sm:pt-16">
      {/* The headline changes as the payment confirms: announce it. */}
      <div aria-live="polite" className="text-center">
        <span
          aria-hidden
          className={cn(
            "mx-auto grid size-16 place-items-center rounded-full",
            failed ? "bg-destructive/10 text-destructive" : awaiting ? "bg-cream text-gold-700" : "bg-sage text-forest-950",
          )}
        >
          {icon}
        </span>
        <h1 className="mx-auto mt-6 max-w-2xl text-balance text-4xl text-forest-950 sm:text-5xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-ink-soft">{lead}</p>
      </div>

      <div className="mx-auto mt-8 flex max-w-md flex-col items-center gap-1 rounded-2xl border border-gold-500/30 bg-sage-100/60 px-6 py-4 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-gold-700">Order number</p>
        <p className="font-display text-2xl font-semibold tracking-wide text-forest-950">{orderNumber}</p>
        <p className="text-xs text-ink-soft">Keep it handy to track your order or ask us about it.</p>
      </div>

      {order && !failed && (
        <Card className="mt-8">
          <OrderTimeline order={order} />
        </Card>
      )}
      {lookup.state === "error" && (
        <p className="mt-6 text-center text-sm text-ink-soft">
          We couldn’t load the latest status just now. You can check it any time on the{" "}
          <Link href={`/track?number=${encodeURIComponent(orderNumber)}`} className="font-medium text-gold-700 underline underline-offset-2">
            track order
          </Link>{" "}
          page.
        </p>
      )}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card title="Order summary">
          {items.length ? (
            <OrderItems items={items} />
          ) : (
            <div className="space-y-3" aria-busy={pollingNow || undefined}>
              <div className="h-14 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
              <div className="h-14 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
            </div>
          )}
          <dl className="mt-3 border-t border-forest-900/10 pt-3 text-sm">
            {stash && (
              <>
                <div className="flex justify-between py-1.5">
                  <dt className="text-ink-soft">Subtotal</dt>
                  <dd className="tabular-nums text-forest-950">{formatInr(stash.subtotalAmount)}</dd>
                </div>
                {stash.discounts.map((d) => (
                  <div key={`${d.title}-${d.code}`} className="flex justify-between py-1.5">
                    <dt className="text-ink-soft">{d.code ? `Code ${d.code}` : d.title}</dt>
                    <dd className="tabular-nums font-medium text-gold-700">−{formatInr(d.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between py-1.5">
                  <dt className="text-ink-soft">Shipping</dt>
                  <dd className="tabular-nums text-forest-950">{stash.shippingAmount ? formatInr(stash.shippingAmount) : "Free"}</dd>
                </div>
                {!stash.taxInclusive && stash.taxAmount > 0 && (
                  <div className="flex justify-between py-1.5">
                    <dt className="text-ink-soft">GST</dt>
                    <dd className="tabular-nums text-forest-950">{formatInr(stash.taxAmount)}</dd>
                  </div>
                )}
              </>
            )}
            <div className="mt-1 flex justify-between border-t border-forest-900/10 pt-3">
              <dt className="font-display text-base font-medium text-forest-950">Total</dt>
              <dd className="font-display text-lg font-semibold tabular-nums text-forest-950">{formatInr(total)}</dd>
            </div>
            {method === "cod" && paidOnline > 0 && (
              <div className="flex justify-between py-1.5">
                <dt className="text-ink-soft">{awaiting ? "Advance to pay online" : "Paid online"}</dt>
                <dd className="tabular-nums text-forest-950">{formatInr(paidOnline)}</dd>
              </div>
            )}
            {method === "cod" && (
              <div className="flex justify-between py-1.5">
                <dt className="text-ink-soft">Due in cash on delivery</dt>
                <dd className="tabular-nums font-medium text-forest-950">{formatInr(dueOnDelivery)}</dd>
              </div>
            )}
            {stash?.taxInclusive && stash.taxAmount > 0 && (
              <p className="pt-1 text-xs text-ink-soft">Includes {formatInr(stash.taxAmount)} GST</p>
            )}
          </dl>
        </Card>

        <div className="grid gap-6">
          {!failed && (
            <Card title="What happens next">
              <ol className="grid gap-5">
                <Step icon={<Mail className="size-5" />} title="Confirmation on its way">
                  {awaiting
                    ? `Once your payment is confirmed, we’ll email the details to ${emailTarget}.`
                    : `We’ve sent the order details to ${emailTarget}.`}
                </Step>
                <Step icon={<PackageCheck className="size-5" />} title="Packed and dispatched">
                  When your order ships, we’ll send you the courier’s tracking details.
                </Step>
                {method === "cod" && (
                  <Step icon={<Banknote className="size-5" />} title="Pay on delivery">
                    Keep {formatInr(dueOnDelivery)} ready in cash for the courier.
                  </Step>
                )}
              </ol>
            </Card>
          )}

          {stash && (
            <Card title="Delivering to">
              <p className="flex gap-3 text-sm leading-relaxed text-ink-soft">
                <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-700" />
                <span>
                  <b className="block font-medium text-forest-950">{stash.name}</b>
                  {stash.address.line1}
                  {stash.address.line2 ? `, ${stash.address.line2}` : ""}
                  <br />
                  {stash.address.city}, {stash.address.state} {stash.address.pincode}
                  <br />
                  {stash.phone}
                </span>
              </p>
            </Card>
          )}

          <Card title="Need help?">
            <ul className="grid gap-3 text-sm">
              <li>
                <a href={tel(site.phone.consult)} className="inline-flex min-h-11 items-center gap-3 font-medium text-forest-950 hover:text-gold-700">
                  <Phone aria-hidden className="size-4 text-gold-700" />
                  Call {site.phone.consult}
                </a>
              </li>
              <li>
                <a
                  href={site.whatsapp.deliveryLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-3 font-medium text-forest-950 hover:text-gold-700"
                >
                  <MessageCircle aria-hidden className="size-4 text-gold-700" />
                  WhatsApp {site.whatsapp.delivery}
                </a>
              </li>
            </ul>
          </Card>
        </div>
      </div>

      <div className="mt-7 sm:mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Link
          href={`/track?number=${encodeURIComponent(orderNumber)}`}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-forest-900 px-7 text-sm font-semibold text-ivory shadow-soft hover:bg-forest-800"
        >
          Track this order
          <ArrowRight aria-hidden className="size-4" />
        </Link>
        <Link
          href="/shop"
          className="inline-flex min-h-12 items-center rounded-full border border-forest-900/20 px-7 text-sm font-semibold text-forest-900 hover:border-sage hover:bg-sage"
        >
          Continue shopping
        </Link>
      </div>
    </Container>
  );
}

export function ConfirmationSkeleton() {
  return (
    <Container className="max-w-5xl pb-12 sm:pb-24 pt-8 sm:pt-16" aria-busy="true" aria-label="Loading your order">
      <div className="mx-auto size-16 animate-pulse rounded-full bg-cream motion-reduce:animate-none" />
      <div className="mx-auto mt-6 h-12 max-w-md animate-pulse rounded-xl bg-cream motion-reduce:animate-none" />
      <div className="mx-auto mt-4 h-5 max-w-sm animate-pulse rounded bg-cream motion-reduce:animate-none" />
      <div className="mt-7 sm:mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-72 animate-pulse rounded-3xl bg-cream/80 motion-reduce:animate-none" />
        <div className="h-72 animate-pulse rounded-3xl bg-cream/80 motion-reduce:animate-none" />
      </div>
    </Container>
  );
}
