"use client";

import Link from "next/link";
import { use, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { browser } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Loader2,
  Lock,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { ecommerce } from "@store/analytics";
import type { CheckoutInput, PaymentMethod } from "@store/storefront-kit";
import { newIdempotencyKey, placeOrder, trackedItem, useAuth, useCart } from "@store/storefront-kit/react";
import { storeApi } from "@/lib/store";
import { SignIn } from "@/components/store/account/sign-in";
import { site, tel } from "@/content/site";
import { cn } from "@/lib/cn";
import { Container } from "@/components/ui/container";
import { setDiscountCode, useDiscountCode } from "@/components/store/cart/discount-code";
import { EmptyCart } from "@/components/store/cart/empty-cart";
import { formatInr } from "@/components/store/cart/money";
import { placeFromPin } from "@/lib/pin-autofill";
import { useCartSettling } from "@/components/store/cart/use-cart-ready";
import { useQuote } from "@/components/store/cart/use-quote";
import { CheckoutSummary } from "./checkout-summary";
import { refineCheckoutError } from "./errors";
import { SelectField, TextField } from "./form-field";
import { checkEmail, checkINMobile, checkPersonName, checkPincode, checkText, INPUT_ATTRS } from "@store/core";
import { IN_STATES, isState, MOBILE_INPUT_MAX, MOBILE_RE, typedMobile } from "./india";
import { stashOrder } from "./order-stash";
import { codAdvance } from "./order-totals";
import { methodAvailability, PaymentOptions } from "./payment-options";
import { useServiceability, type PinCheck } from "./use-serviceability";

/* ───────────────────────────── form state ───────────────────────────── */

interface Draft {
  name: string;
  phone: string;
  email: string;
  line1: string;
  line2: string;
  pincode: string;
  /** The PIN code the city and state belong to (lib/pin-autofill.ts). */
  placePin: string;
  city: string;
  state: string;
  whatsappOptIn: boolean;
}
type FieldName = Exclude<keyof Draft, "whatsappOptIn" | "placePin">;
type Errors = Partial<Record<FieldName, string>>;

const EMPTY: Draft = {
  name: "",
  phone: "",
  email: "",
  line1: "",
  line2: "",
  pincode: "",
  placePin: "",
  city: "",
  state: "",
  whatsappOptIn: true,
};

/** Typed details survive a reload, a failed payment or a trip back to the cart, for this tab only. */
const DRAFT_KEY = "keva_checkout_draft";
function readDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Field order, top to bottom: the first invalid one gets focus after a failed submit. */
const FIELDS: FieldName[] = ["name", "phone", "email", "line1", "line2", "pincode", "city", "state"];

/**
 * What is wrong with one field, or "" when it is fine. The rules are the shared ones in @store/core, which the
 * API applies to the same body; an empty required field gets this form's own wording.
 */
function fieldError(field: FieldName, d: Draft): string {
  switch (field) {
    case "name":
      if (!d.name.trim()) return "Enter your full name.";
      return checkPersonName(d.name) ? "Enter your full name, using letters only." : "";
    case "phone":
      if (!d.phone) return "Enter your 10-digit mobile number.";
      return checkINMobile(d.phone) ?? "";
    case "email":
      if (!d.email.trim()) return "Enter your email so we can send your order confirmation.";
      return checkEmail(d.email) ?? "";
    case "line1":
      if (!d.line1.trim()) return "Enter your flat or house number and street.";
      return checkText(d.line1, { min: 3, max: 200 }) ?? "";
    case "line2":
      return checkText(d.line2, { required: false, max: 200 }) ?? "";
    case "pincode":
      return checkPincode(d.pincode) ?? "";
    case "city":
      if (!d.city.trim()) return "Enter your city or town.";
      return checkText(d.city, { min: 2, max: 80 }) ?? "";
    case "state":
      return isState(d.state) ? "" : "Select your state.";
  }
}

/* ───────────────────────────── small pieces ───────────────────────────── */

function Section({ step, title, children }: { step: number; title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-3xl border border-forest-900/10 bg-card/70 p-4 shadow-soft sm:p-7">
      <div className="mb-4 flex items-center gap-3 sm:mb-5">
        <span aria-hidden className="grid size-8 place-items-center rounded-full bg-sage text-sm font-semibold text-forest-950">
          {step}
        </span>
        <h2 id={id} className="font-display text-xl text-forest-950">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

/** `codOffered`: false while the store has COD switched off, so the PIN check doesn't advertise it. */
function PinStatus({ pin, city, codOffered }: { pin: PinCheck; city: string; codOffered: boolean }) {
  let body: ReactNode = null;
  if (pin.state === "checking") {
    body = (
      <span className="flex items-center gap-2 text-ink-soft">
        <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
        Checking delivery to {pin.pincode}…
      </span>
    );
  } else if (pin.state === "error") {
    body = (
      <span className="text-ink-soft">
        We couldn’t check delivery just now. We’ll confirm it when you place your order.
      </span>
    );
  } else if (pin.state === "done" && !pin.result.serviceable) {
    body = (
      <span className="flex items-start gap-2 text-destructive">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        We don’t deliver to {pin.pincode} yet. Please check the PIN code, or use another address.
      </span>
    );
  } else if (pin.state === "done") {
    const where = pin.result.city ?? (city.trim() || `PIN code ${pin.pincode}`);
    body = (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex items-center gap-2 font-medium text-gold-700">
          <Truck aria-hidden className="size-4" />
          We deliver to {where}
        </span>
        {codOffered && (
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-medium",
              pin.result.cod ? "bg-sage-100 text-forest-900" : "bg-cream text-ink-soft",
            )}
          >
            {pin.result.cod ? "Cash on Delivery available" : "Online payment only"}
          </span>
        )}
      </span>
    );
  }
  return (
    <p aria-live="polite" className="mt-3 min-h-6 text-sm">
      {body}
    </p>
  );
}

/* ───────────────────────────── the form ───────────────────────────── */

/**
 * Checkout, for signed-in shoppers: anyone else gets the sign-in step in place of the form, with their cart
 * and anything already typed kept. Renders in the browser only (`use(browser())`): it reads the cart token and the
 * saved draft from storage on its first render, and nothing on it belongs in server HTML.
 */
export function CheckoutForm() {
  use(browser("Checkout reads the shopper's cart and saved details from browser storage."));

  const router = useRouter();
  const { cart, stored, clearCart } = useCart();
  const settling = useCartSettling();
  const [code] = useDiscountCode();

  const [draft, setDraft] = useState<Draft>(readDraft);
  const [errors, setErrors] = useState<Errors>({});
  const [chosen, setChosen] = useState<PaymentMethod>("prepaid");
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const placingRef = useRef(false);
  /** The idempotency key for the current attempt, and the inputs it was minted for. */
  const attempt = useRef<{ key: string; fingerprint: string } | null>(null);

  // Signed in: fill whatever is still empty from the account (name, email and verified phone),
  // then the default saved address. Never overwrites what the shopper typed. Orders placed with
  // the access token land in their account.
  const { ready: authReady, signedIn, session, accessToken } = useAuth();
  const prefilledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!session || !accessToken || prefilledFor.current === session.user.id) return;
    prefilledFor.current = session.user.id;
    const u = session.user;
    const name = String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? "");
    const phone = (u.phone ?? "").replace(/^\+?91/, "");
    setDraft((d) => ({
      ...d,
      name: d.name || name,
      email: d.email || (u.email ?? ""),
      phone: d.phone || (MOBILE_RE.test(phone) ? phone : ""),
    }));
    storeApi.account
      .addresses(accessToken)
      .then((list) => {
        const a = list.find((x) => x.isDefault) ?? list[0];
        if (!a) return;
        const aPhone = (a.phone ?? "").replace(/^\+?91/, "");
        setDraft((d) =>
          d.line1 || d.pincode
            ? d
            : {
                ...d,
                name: d.name || (a.name ?? ""),
                phone: d.phone || (MOBILE_RE.test(aPhone) ? aPhone : ""),
                line1: a.line1,
                line2: a.line2 ?? "",
                city: a.city,
                state: isState(a.state) ? a.state : d.state,
                pincode: a.pincode,
                placePin: a.pincode,
              },
        );
      })
      .catch(() => {});
  }, [session, accessToken]);

  const lines = useMemo(() => cart?.lines ?? [], [cart?.lines]);
  const prepaid = useQuote("prepaid", code, lines.length > 0);
  const cod = useQuote("cod", code, lines.length > 0);

  const pin = useServiceability(draft.pincode, (result) => {
    // Autofill city and state from the PIN. A changed PIN replaces them; the same one never undoes a correction.
    const state = isState(result.state) ? result.state : null;
    setDraft((d) => placeFromPin(d, { pincode: result.pincode, city: result.city, state }));
    if (result.city || state) setErrors((e) => ({ ...e, city: result.city ? "" : e.city, state: state ? "" : e.state }));
  });

  const availability = methodAvailability(prepaid.quote, cod.quote, pin);
  // COD that stops being possible (PIN, cart value) falls back to online payment on its own; the
  // shopper's own choice comes back if it becomes possible again.
  const autoSwitched = chosen === "cod" && !availability.cod.ok && availability.prepaid.ok;
  const method: PaymentMethod = autoSwitched ? "prepaid" : chosen;
  const active = method === "cod" ? cod : prepaid;
  const totals = active.quote?.totals ?? null;
  const advance = method === "cod" && totals ? codAdvance(totals) : 0;
  const rxMode = prepaid.quote?.prescriptionMode ?? null;
  const rxLines = lines.filter((l) => l.rxRequired);
  const outOfStock = lines.some((l) => !l.inStock);
  const pinUnserviceable = pin.state === "done" && !pin.result.serviceable;
  const methodBlocked = !availability[method].ok;

  // Keep the draft for this tab, so a reload or a failed payment never loses what was typed.
  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* storage blocked: the form still works, it just won't survive a reload */
    }
  }, [draft]);

  // begin_checkout once per visit, on the first render with priced lines.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !totals || !lines.length) return;
    started.current = true;
    ecommerce.checkoutStarted({ items: lines.map((l) => trackedItem(l)), totalAmount: totals.totalAmount });
  }, [lines, totals]);

  // Each checkout section, reported once the first time it is complete (where do people stop?).
  const steps = useRef(new Set<string>());
  useEffect(() => {
    if (!lines.length) return;
    const report = (step: "contact" | "address" | "shipping" | "details", done: boolean) => {
      if (!done || steps.current.has(step)) return;
      steps.current.add(step);
      ecommerce.checkoutStepCompleted({ step, totalAmount: totals?.totalAmount, items: lines.map((l) => trackedItem(l)) });
    };
    const contact = !fieldError("name", draft) && !fieldError("phone", draft) && !fieldError("email", draft);
    const address = (["line1", "pincode", "city", "state"] as const).every((f) => !fieldError(f, draft));
    const shipping = pin.state === "done" && pin.result.serviceable;
    report("contact", contact);
    report("address", address);
    report("shipping", shipping);
    report("details", contact && address && shipping);
  }, [draft, pin, lines, totals?.totalAmount]);

  function update<K extends keyof Draft>(field: K, value: Draft[K]) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    // Fixing a field clears its error as soon as it is right; it never nags mid-typing.
    if (field !== "whatsappOptIn" && errors[field as FieldName]) {
      setErrors((e) => ({ ...e, [field]: fieldError(field as FieldName, next) }));
    }
  }

  function blur(field: FieldName) {
    // Only judge a field once something is in it; empty ones are flagged on submit.
    const value = draft[field];
    if (typeof value === "string" && value.trim()) setErrors((e) => ({ ...e, [field]: fieldError(field, draft) }));
  }

  function chooseMethod(next: PaymentMethod) {
    if (next === method) return;
    setChosen(next);
    setSubmitError("");
    ecommerce.paymentMethodSelected({ method: next, totalAmount: (next === "cod" ? cod : prepaid).quote?.totals.totalAmount });
  }

  function showSubmitError(message: string) {
    setSubmitError(message);
    // After the commit, so the alert is in the DOM: bring it into view and focus it, since on a
    // phone it sits far above the sticky button that was pressed.
    requestAnimationFrame(() => {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      errorRef.current?.focus({ preventScroll: true });
    });
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (placingRef.current || !stored || !totals || !accessToken) return;

    const found: Errors = {};
    for (const f of FIELDS) {
      const msg = fieldError(f, draft);
      if (msg) found[f] = msg;
    }
    setErrors(found);
    const bad = Object.keys(found);
    if (bad.length) {
      ecommerce.checkoutValidationFailed({ fields: bad, paymentMethod: method });
      setSubmitError(
        bad.length === 1
          ? "One detail above needs another look. It’s marked in red."
          : `${bad.length} details above need another look. They’re marked in red.`,
      );
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>("#checkout-form [aria-invalid='true']");
        first?.scrollIntoView({ behavior: "smooth", block: "center" });
        first?.focus({ preventScroll: true });
      });
      return;
    }
    if (pinUnserviceable) {
      showSubmitError("We don’t deliver to this PIN code yet. Please check it, or use another address.");
      return;
    }

    const phone = `+91${draft.phone}`;
    const checkout: CheckoutInput = {
      cartId: stored.id,
      email: draft.email.trim(),
      phone,
      shippingAddress: {
        name: draft.name.trim(),
        phone,
        line1: draft.line1.trim(),
        line2: draft.line2.trim() || null,
        city: draft.city.trim(),
        state: draft.state,
        pincode: draft.pincode,
        country: "IN",
      },
      paymentMethod: method,
      code,
      whatsappOptIn: draft.whatsappOptIn,
    };

    // One key per attempt. Pressing again with exactly the same order (after closing the payment
    // window, say) reuses it, so the API hands back the same order instead of opening a second;
    // any change to the details, method, code or cart is a new attempt with a new key.
    const fingerprint = JSON.stringify([checkout, lines.map((l) => [l.id, l.quantity])]);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { key: newIdempotencyKey(), fingerprint };

    placingRef.current = true;
    setPlacing(true);
    setSubmitError("");
    const items = lines.map((l) => trackedItem(l));

    const outcome = await placeOrder({
      api: storeApi,
      checkout,
      cartToken: stored.token,
      idempotencyKey: attempt.current.key,
      bearer: accessToken,
      brandName: site.name,
      themeColor: "#3c6b22",
      prefill: { name: checkout.shippingAddress.name, email: checkout.email, contact: phone },
      items,
      totalAmount: totals.totalAmount,
      discountCode: code,
    });

    if (outcome.status === "confirmed") {
      const order = outcome.order;
      stashOrder({
        orderNumber: order.orderNumber,
        email: checkout.email,
        phone,
        name: checkout.shippingAddress.name,
        paymentMethod: order.paymentMethod,
        totalAmount: order.totalAmount,
        subtotalAmount: totals.subtotalAmount,
        discountAmount: totals.discountAmount,
        shippingAmount: totals.shippingAmount,
        taxAmount: totals.taxAmount,
        taxInclusive: totals.config.taxInclusive !== false,
        discounts: totals.appliedDiscounts.map((d) => ({ title: d.title, code: d.code, amount: d.amount })),
        advanceAmount: order.paymentMethod === "cod" ? Math.max(0, order.totalAmount - order.codAmount) : 0,
        lines: lines.map((l) => ({
          id: l.id,
          title: l.productTitle,
          variant: l.variantTitle,
          quantity: l.quantity,
          lineTotal: l.lineTotal,
          imagePath: l.imagePath,
        })),
        address: {
          line1: checkout.shippingAddress.line1,
          line2: checkout.shippingAddress.line2,
          city: checkout.shippingAddress.city,
          state: checkout.shippingAddress.state,
          pincode: checkout.shippingAddress.pincode,
        },
        analytics: { items, discountCode: code },
      });
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      setPlaced(order.orderNumber);
      setDiscountCode(null);
      clearCart();
      router.push(`/checkout/confirmation/${encodeURIComponent(order.orderNumber)}`);
      return;
    }

    placingRef.current = false;
    setPlacing(false);

    if (outcome.status === "dismissed") {
      // The order row exists unpaid; the same key reopens it on the next press.
      showSubmitError(outcome.message);
      return;
    }

    // Nothing was charged. A fresh key next time, so the API voids this attempt and starts clean.
    attempt.current = null;
    const refined = refineCheckoutError(outcome.code, outcome.message);
    if (outcome.switchTo) setChosen(outcome.switchTo);
    if (refined.dropCode) setDiscountCode(null);
    if (outcome.clearCart) clearCart();
    showSubmitError(refined.message);
  }

  /* ───────────── render ───────────── */

  if (placed) {
    return (
      <Container className="py-12 sm:py-24 text-center" aria-live="polite">
        <CheckCircle2 aria-hidden className="mx-auto size-12 text-gold-700" strokeWidth={1.5} />
        <p className="mt-4 font-display text-2xl text-forest-950">Order {placed} placed</p>
        <p className="mt-2 text-ink-soft">Taking you to your order confirmation…</p>
      </Container>
    );
  }

  // A payment under way is never swapped for the sign-in step, even if the session lapses meanwhile.
  if ((settling && !lines.length) || (!authReady && !placing)) return <CheckoutSkeleton />;

  if (!lines.length) {
    return (
      <Container className="py-11 sm:py-16">
        <div className="rounded-3xl bg-cream/60">
          <EmptyCart title="Nothing to check out yet" />
        </div>
      </Container>
    );
  }

  const blockers: string[] = [];
  if (outOfStock) blockers.push("An item in your cart isn’t available in that quantity. Update your cart to continue.");
  if (rxMode && rxLines.length)
    blockers.push(
      `${rxLines.map((l) => l.productTitle).join(", ")} ${rxLines.length === 1 ? "needs" : "need"} a doctor’s prescription. Online prescription upload isn’t available yet: remove ${rxLines.length === 1 ? "it" : "them"} to order the rest, or call us on ${site.phone.consult} and our pharmacy team will help.`,
    );
  if (!availability.prepaid.ok && !availability.cod.ok)
    blockers.push("We can’t take payment for this order right now. Please try again in a little while, or call us.");
  else if (methodBlocked) blockers.push(availability[method].reason ?? "This payment method isn’t available.");
  const blocked = blockers.length > 0;
  const needsSignIn = !signedIn && !placing;

  const cta = placing
    ? method === "cod" && advance > 0
      ? "Opening secure payment…"
      : method === "cod"
        ? "Placing your order…"
        : "Opening secure payment…"
    : !totals
      ? "Place order"
      : method === "cod"
        ? advance > 0
          ? `Pay ${formatInr(advance)} to confirm order`
          : `Place order · ${formatInr(totals.totalAmount)}`
        : `Pay ${formatInr(totals.totalAmount)} securely`;

  const summary = (
    <CheckoutSummary
      lines={lines}
      totals={totals}
      method={method}
      pending={active.pending}
      discountError={active.quote?.discountError ?? null}
    />
  );

  return (
    <Container className="pb-12 pt-6 sm:pb-40 sm:pt-12 lg:pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/cart"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-gold-700 underline-offset-4 hover:underline"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Back to cart
        </Link>
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Lock aria-hidden className="size-4 text-gold-700" />
          Secure checkout
        </p>
      </div>
      <h1 className="mt-4 text-4xl text-forest-950 sm:text-5xl">Checkout</h1>

      <div className="mt-5 grid items-start gap-5 sm:mt-8 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-10">
        <div className="min-w-0">
          {/* Phones: the summary folds away above the form; its total is always visible. */}
          <div className="mb-6 rounded-3xl border border-forest-900/10 bg-card/70 shadow-soft lg:hidden">
            <button
              type="button"
              aria-expanded={summaryOpen}
              aria-controls="checkout-summary-mobile"
              onClick={() => setSummaryOpen((v) => !v)}
              className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-5 text-left"
            >
              <span className="flex items-center gap-2 font-medium text-forest-950">
                {summaryOpen ? "Hide" : "Show"} order summary
                <ChevronDown aria-hidden className={cn("size-4 transition-transform", summaryOpen && "rotate-180")} />
              </span>
              <span className="font-display text-lg font-semibold tabular-nums text-forest-950">
                {totals ? formatInr(totals.totalAmount) : ""}
              </span>
            </button>
            <div id="checkout-summary-mobile" hidden={!summaryOpen} className="border-t border-forest-900/10 px-5 pb-5">
              {summary}
            </div>
          </div>

          {needsSignIn ? (
            <section
              aria-labelledby="checkout-sign-in"
              className="rounded-3xl border border-forest-900/10 bg-card/70 p-4 shadow-soft sm:p-7"
            >
              <div className="mx-auto max-w-md">
                <h2 id="checkout-sign-in" className="font-display text-xl text-forest-950">
                  Sign in to place your order
                </h2>
                <p className="mb-5 mt-1.5 text-sm leading-relaxed text-ink-soft">
                  Your cart is saved. After signing in you’ll add your address and pay, and you can follow the order from
                  your account.
                </p>
                <SignIn plain next="/checkout" />
              </div>
            </section>
          ) : (
          <form id="checkout-form" noValidate onSubmit={(e) => void submit(e)} className="grid gap-4 sm:gap-6">
            <Section step={1} title="Contact details">
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                <TextField
                  {...INPUT_ATTRS.personName}
                  label="Full name"
                  className="sm:col-span-2"
                  name="name"
                  value={draft.name}
                  onChange={(e) => update("name", e.target.value)}
                  onBlur={() => blur("name")}
                  error={errors.name}
                />
                <TextField
                  {...INPUT_ATTRS.inMobile}
                  label="Mobile number"
                  prefix="+91"
                  name="phone"
                  maxLength={MOBILE_INPUT_MAX}
                  placeholder="98765 43210"
                  value={draft.phone}
                  onChange={(e) => update("phone", typedMobile(e.target.value))}
                  onBlur={() => blur("phone")}
                  error={errors.phone}
                  hint="For delivery updates from the courier."
                />
                <TextField
                  {...INPUT_ATTRS.email}
                  label="Email"
                  name="email"
                  value={draft.email}
                  onChange={(e) => update("email", e.target.value)}
                  onBlur={() => blur("email")}
                  error={errors.email}
                  hint="Your order confirmation goes here."
                />
              </div>
              <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-sage-100/50 p-4">
                <input
                  type="checkbox"
                  checked={draft.whatsappOptIn}
                  onChange={(e) => update("whatsappOptIn", e.target.checked)}
                  className="mt-0.5 size-5 shrink-0 cursor-pointer accent-gold-700"
                />
                <span className="text-sm">
                  <span className="font-medium text-forest-950">Send me order updates on WhatsApp</span>
                  <span className="mt-0.5 block text-ink-soft">
                    Confirmation, dispatch and delivery messages to this number. You can stop them at any time.
                  </span>
                </span>
              </label>
            </Section>

            <Section step={2} title="Delivery address">
              <div className="grid gap-3 sm:grid-cols-6 sm:gap-4">
                <TextField
                  {...INPUT_ATTRS.line}
                  label="Flat, house no., building, street"
                  className="sm:col-span-6"
                  name="address-line1"
                  autoComplete="address-line1"
                  value={draft.line1}
                  onChange={(e) => update("line1", e.target.value)}
                  onBlur={() => blur("line1")}
                  error={errors.line1}
                />
                <TextField
                  {...INPUT_ATTRS.line}
                  label="Area, locality or landmark"
                  optional
                  className="sm:col-span-6"
                  name="address-line2"
                  autoComplete="address-line2"
                  value={draft.line2}
                  onChange={(e) => update("line2", e.target.value)}
                  onBlur={() => blur("line2")}
                  error={errors.line2}
                />
                <TextField
                  {...INPUT_ATTRS.pincode}
                  label="PIN code"
                  className="sm:col-span-2"
                  name="postal-code"
                  value={draft.pincode}
                  onChange={(e) => update("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onBlur={() => blur("pincode")}
                  error={errors.pincode || (pinUnserviceable ? "We don’t deliver here yet." : undefined)}
                />
                <TextField
                  label="City or town"
                  className="sm:col-span-2"
                  name="city"
                  autoComplete="address-level2"
                  maxLength={80}
                  value={draft.city}
                  onChange={(e) => update("city", e.target.value)}
                  onBlur={() => blur("city")}
                  error={errors.city}
                />
                <SelectField
                  label="State"
                  className="sm:col-span-2"
                  name="state"
                  autoComplete="address-level1"
                  value={draft.state}
                  onChange={(e) => {
                    update("state", e.target.value);
                    setErrors((er) => ({ ...er, state: "" }));
                  }}
                  error={errors.state}
                >
                  <option value="">Select…</option>
                  {IN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </SelectField>
              </div>
              <PinStatus pin={pin} city={draft.city} codOffered={availability.cod.offered} />
            </Section>

            <Section step={3} title="Payment">
              <PaymentOptions
                method={method}
                onChange={chooseMethod}
                prepaid={prepaid.quote}
                cod={cod.quote}
                availability={availability}
              />
              {autoSwitched && (
                <p className="mt-3 text-sm text-ink-soft" aria-live="polite">
                  Cash on Delivery isn’t available for this order, so we’ve selected online payment.
                </p>
              )}
              <p className="mt-4 flex items-start gap-2 text-sm text-ink-soft">
                <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-700" />
                Payments are processed by Razorpay. We never see or store your card or UPI details.
              </p>
            </Section>

            {blocked && (
              <div className="rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">
                {blockers.map((b) => (
                  <p key={b} className="flex items-start gap-2">
                    <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {b}
                  </p>
                ))}
              </div>
            )}

            <p
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              className={cn(
                "flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive outline-none",
                !submitError && "hidden",
              )}
            >
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{submitError}</span>
            </p>

            {/* One submit button: a sticky bar on phones (above the site's floating call/chat
                buttons), part of the page flow from lg up. */}
            <div className="fixed inset-x-0 bottom-0 z-[45] border-t border-forest-900/10 bg-ivory px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-12px_32px_-16px_rgb(13_31_23/0.25)] lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
              <div className="mx-auto flex max-w-xl items-center gap-4 lg:max-w-none">
                <div className="shrink-0 lg:hidden">
                  <p className="text-xs text-ink-soft">{method === "cod" && advance > 0 ? "Pay now" : "Total"}</p>
                  <p className={cn("font-display text-lg font-semibold tabular-nums text-forest-950", active.pending && "opacity-60")}>
                    {totals ? formatInr(method === "cod" && advance > 0 ? advance : totals.totalAmount) : "—"}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={placing || blocked || !totals}
                  className="inline-flex min-h-14 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-900 px-6 text-base font-semibold text-ivory shadow-soft transition-[background-color,translate,opacity] duration-300 enabled:hover:-translate-y-0.5 enabled:hover:bg-forest-800 disabled:cursor-not-allowed disabled:opacity-60 lg:w-full"
                >
                  {placing ? (
                    <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Lock aria-hidden className="size-4" />
                  )}
                  {cta}
                </button>
              </div>
            </div>
            <p className="hidden text-center text-xs leading-relaxed text-ink-soft lg:block">
              By placing your order you agree to our{" "}
              <Link href="/terms-privacy-policy" className="underline underline-offset-2 hover:text-forest-950">
                terms and privacy policy
              </Link>
              . Questions? Call{" "}
              <a href={tel(site.phone.consult)} className="underline underline-offset-2 hover:text-forest-950">
                {site.phone.consult}
              </a>
              .
            </p>
          </form>
          )}
        </div>

        <aside
          aria-label="Order summary"
          className="hidden rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft lg:sticky lg:top-28 lg:block"
        >
          <h2 className="font-display text-2xl text-forest-950">Order summary</h2>
          <div className="mt-2">{summary}</div>
        </aside>
      </div>
    </Container>
  );
}

export function CheckoutSkeleton() {
  return (
    <Container className="pb-12 sm:pb-24 pt-8 sm:pt-12" aria-busy="true" aria-label="Loading checkout">
      <div className="h-11 w-32 animate-pulse rounded-full bg-cream motion-reduce:animate-none" />
      <div className="mt-4 h-12 w-56 animate-pulse rounded-xl bg-cream motion-reduce:animate-none" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-10">
        <div className="grid gap-4 sm:gap-6">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-3xl bg-cream/80 motion-reduce:animate-none" />
          ))}
        </div>
        <div className="hidden h-96 animate-pulse rounded-3xl bg-cream/80 motion-reduce:animate-none lg:block" />
      </div>
    </Container>
  );
}
