"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth, openRazorpay } from "@store/storefront-kit/react";
import { engagement } from "@store/analytics";
import { INPUT_ATTRS } from "@store/core";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ctaHref, site } from "@/content/site";
import { consentCopy } from "@/content/consent";
import { yogaLearn } from "@/content/yoga";
import { LOGIN_PATH } from "@/lib/auth";
import { rupees, track } from "@/lib/journey";
import { storeApi } from "@/lib/store";
import { formatYogaPrice, YOGA_MONTH_CHOICES } from "@/lib/yoga-format";
import {
  apiCode,
  apiStatus,
  ENROL_NAME_MAX,
  enrolErrorText,
  isFinalVerifyFailure,
  validateEnrolForm,
  type EnrolFormErrors,
  type EnrolFormValues,
} from "@/lib/yoga-learn";

const FAST_POLL = { every: 3000, forMs: 60_000 };
/** Gaps (ms) between re-reads after the window is closed: at about 5 s, 15 s and 30 s. */
const DISMISS_CHECKS = [5000, 10_000, 15_000];
const SLOW_POLL = { every: 15_000, forMs: 600_000 };

/** Names in analytics events: the enrolment dialog (form_*) and the course fee (service_payment_*). */
const FORM = "yoga_enrol";
const SERVICE = "course";

const buttonClass =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-[color,background-color,box-shadow] duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900 disabled:cursor-not-allowed disabled:opacity-60";
const inputClass =
  "h-12 rounded-xl border-forest-900/25 bg-white px-4 text-base text-forest-900 placeholder:text-ink-soft focus-visible:border-gold-500 focus-visible:ring-gold-500 aria-invalid:border-red-800 md:text-base";
const linkClass = "font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900";

/**
 * idle / working: before Razorpay reports a payment ("you have not been charged" is true, buttons work).
 * confirming / slow / slowStopped / confirmed / paidFailed: after it. The pay button stays hidden for the
 * rest of this page view, so a second payment cannot be started from here.
 */
type Phase = "idle" | "working" | "checking" | "confirming" | "slow" | "slowStopped" | "confirmed" | "paidFailed" | "soon";
const isBusy = (p: Phase) => p !== "idle" && p !== "soon";

type FieldName = keyof EnrolFormValues;
/** Each field's native attributes: the shared bundles from @store/core (lib/yoga-learn.ts applies the same rules). */
const FIELDS: { name: FieldName; label: string; attrs: React.ComponentProps<"input"> }[] = [
  // The API takes a longer name here than the shared bundle's 80, so the name keeps its own cap.
  { name: "name", label: yogaLearn.form.name, attrs: { type: "text", autoComplete: "name", autoCapitalize: "words", maxLength: ENROL_NAME_MAX } },
  { name: "email", label: yogaLearn.form.email, attrs: INPUT_ATTRS.email },
  // Any country's number with its code, in any shape: the phone bundle, not the Indian-mobile one.
  { name: "phone", label: yogaLearn.form.phone, attrs: INPUT_ATTRS.phone },
];

/**
 * Buy a course, or renew it (`renew`). Pressing Enrol opens a form for the customer's name, email and phone
 * (prefilled from the signed-in profile) and the number of months; a renewal asks only for the months, since the
 * details first given are kept. The browser sends the course slug, those details and the months, never an amount: the amount given to Razorpay is the
 * one the API returned with the order. "Confirmed" is shown only after the API confirms it (verify, or a poll): the
 * Razorpay success callback alone never marks anyone enrolled. `onEnrolled` re-reads the customer's enrolments and says
 * whether this course is now enrolled. `onBusyChange` lets the parent keep this component mounted mid-flow.
 * Nothing the customer types goes to analytics, a URL or the console.
 */
export function EnrolButton({
  courseSlug,
  courseTitle,
  price,
  paymentsOn = true,
  renew = false,
  paidUntil = null,
  onEnrolled,
  onBusyChange,
}: {
  courseSlug: string;
  courseTitle: string;
  /** Paise for one month, shown on the button. The charge itself is decided by the API. */
  price: number;
  paymentsOn?: boolean;
  /** Paying again for a course already bought: no details form, and "paid" means the access end date moved on. */
  renew?: boolean;
  /** The access end date (ISO) before this payment; a renewal is confirmed once the customer's end date is later. */
  paidUntil?: string | null;
  onEnrolled: () => Promise<boolean>;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { ready, signedIn, accessToken, session } = useAuth();
  const pathname = usePathname();
  const formId = useId();
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [values, setValues] = useState<EnrolFormValues | null>(null);
  const [months, setMonths] = useState<number>(1);
  // The confirmations box, ticked to start with as on the other forms (CONSENT.md); sent on a first purchase only.
  const [whatsappUpdates, setWhatsappUpdates] = useState(true);
  // The end date when this component first showed, so a renewal is told apart from the access already held.
  const baseline = useRef(paidUntil);
  /** Whether the customer's enrolment list shows this payment: active, and for a renewal a later end date. */
  const shows = useCallback(
    (list: { courseSlug: string; status: string; endsAt: string | null }[]): boolean =>
      list.some((e) => {
        if (e.courseSlug !== courseSlug || e.status !== "active") return false;
        if (!renew || !baseline.current) return true;
        return !!e.endsAt && new Date(e.endsAt).getTime() > new Date(baseline.current).getTime();
      }),
    [courseSlug, renew],
  );
  const [fieldErrors, setFieldErrors] = useState<EnrolFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const inputs = useRef<Partial<Record<FieldName, HTMLInputElement | null>>>({});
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

  /** What the signed-in profile knows; a field stays empty when it is unknown. */
  const profile = useCallback((): EnrolFormValues => {
    const user = session?.user;
    const meta = user?.user_metadata as { full_name?: unknown; name?: unknown } | undefined;
    const name = [meta?.full_name, meta?.name].find((n): n is string => typeof n === "string" && n.trim() !== "") ?? "";
    return { name, email: user?.email ?? "", phone: user?.phone ? `+${user.phone.replace(/^\+/, "")}` : "" };
  }, [session]);

  const openForm = () => {
    engagement.formOpened({ form: FORM, placement: "course_page" });
    setValues((v) => v ?? profile());
    setFieldErrors({});
    setFormError(null);
    setError(null);
    setNotice(null);
    setDialogOpen(true);
    track("yoga_enrol_opened", { amount: rupees(price) });
  };

  /** True once this course shows as enrolled for the customer. */
  const poll = useCallback(
    async (cfg: { every: number; forMs: number }): Promise<boolean> => {
      const stop = Date.now() + cfg.forMs;
      while (alive.current && Date.now() < stop) {
        await new Promise((r) => setTimeout(r, cfg.every));
        if (!alive.current || !token.current) continue;
        try {
          const list = await storeApi.yoga.myEnrolments(token.current);
          if (shows(list)) return true;
        } catch {
          /* keep polling until the time is up */
        }
      }
      return false;
    },
    [shows],
  );

  /** Payment is confirmed server-side: tell the parent to re-read, and keep the "all set" message on screen. */
  const finish = useCallback(async (via: "payment" | "already_enrolled" | "late_confirmation" = "payment") => {
    track("yoga_enrolled", { via });
    setPhase("confirmed");
    await onEnrolled().catch(() => false);
  }, [onEnrolled, setPhase]);

  const afterPayment = useCallback(
    async (
      order: { paymentId: string; amount?: number },
      paid: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
    ) => {
      setReference(paid.razorpay_payment_id);
      setPhase("confirming");
      const paidEvent = (verified: boolean) =>
        engagement.servicePaymentSucceeded({ service: SERVICE, form: FORM, value: order.amount, verified });
      let confirmed = false;
      try {
        const t = token.current;
        if (!t) throw Object.assign(new Error("no token"), { status: 401 });
        const v = await storeApi.yoga.verify(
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
          engagement.servicePaymentFailed({ service: SERVICE, form: FORM, reason: "verify_failed", value: order.amount });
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
            // The gateway said paid; the server has not confirmed it within the wait. The webhook and staff finish it.
            paidEvent(false);
            setPhase("slowStopped");
            return;
          }
        }
      }
      paidEvent(true);
      if (alive.current) await finish();
    },
    [poll, finish, setPhase],
  );

  const submit = useCallback(
    async (v: EnrolFormValues) => {
      if (busy.current || !token.current) return;
      busy.current = true;
      setFormError(null);
      setError(null);
      setNotice(null);
      setPhase("working");
      engagement.formSubmitted({ form: FORM });
      try {
        let order;
        try {
          order = await storeApi.yoga.enrol(
            renew
              ? { courseSlug, months }
              : { courseSlug, name: v.name.trim(), email: v.email.trim(), phone: v.phone.trim(), months, whatsappUpdates },
            token.current,
          );
        } catch (err) {
          if (apiStatus(err) === 404) {
            // Payments are not switched on (or the course is gone): the API is the judge.
            engagement.servicePaymentSkipped({ service: SERVICE, form: FORM, reason: "payment_off" });
            setDialogOpen(false);
            setPhase("soon");
            return;
          }
          if (apiCode(err) === "already_enrolled") {
            // Bought already, or an earlier payment was just confirmed (the API confirms it rather than charge again):
            // show the confirmed state, not an error.
            engagement.servicePaymentSkipped({ service: SERVICE, form: FORM, reason: "already_paid" });
            setDialogOpen(false);
            await finish("already_enrolled");
            return;
          }
          engagement.servicePaymentFailed({ service: SERVICE, form: FORM, reason: "create_failed" });
          setFormError(enrolErrorText(err));
          setPhase("idle");
          return;
        }
        engagement.servicePaymentStarted({ service: SERVICE, form: FORM, value: order.amount });
        // The Razorpay window sits above everything: close the form first so focus is not fought over.
        setDialogOpen(false);
        track("yoga_payment_opened", { amount: rupees(order.amount) });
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
          engagement.servicePaymentFailed({ service: SERVICE, form: FORM, reason: "unavailable", value: order.amount });
          setError(yogaLearn.errors.windowFailed);
          setPhase("idle");
          return;
        }
        if (outcome.status === "unavailable") {
          engagement.servicePaymentFailed({ service: SERVICE, form: FORM, reason: "unavailable", value: order.amount });
          setError(yogaLearn.errors.gateway);
          setPhase("idle");
          return;
        }
        if (outcome.status === "dismissed") {
          // A UPI payment can still be approved after the window is closed: look before offering the button again.
          setPhase("checking");
          let reads = 0;
          for (const wait of DISMISS_CHECKS) {
            await new Promise((res) => setTimeout(res, wait));
            if (!alive.current) return;
            try {
              const list = token.current ? await storeApi.yoga.myEnrolments(token.current) : null;
              if (list) reads += 1;
              if (list && shows(list)) {
                engagement.servicePaymentSucceeded({ service: SERVICE, form: FORM, value: order.amount, verified: true });
                await finish();
                return;
              }
            } catch {
              /* check again at the next time */
            }
          }
          engagement.servicePaymentFailed({ service: SERVICE, form: FORM, reason: "dismissed", value: order.amount });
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
    [afterPayment, setPhase, courseSlug, finish, months, renew, shows, whatsappUpdates],
  );

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!values) return;
    // A renewal has no details to check: the ones first given are kept by the API.
    if (renew) return void submit(values);
    const errs = validateEnrolForm(values);
    setFieldErrors(errs);
    const first = FIELDS.find((f) => errs[f.name]);
    if (first) {
      inputs.current[first.name]?.focus();
      return;
    }
    void submit(values);
  };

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
  const working = phase === "working";
  const showButton = !isBusy(phase) || phase === "checking";

  return (
    <div>
      {showButton && (
        <button type="button" className={buttonClass} disabled={phase === "checking"} onClick={openForm}>
          {`${renew ? yogaLearn.renew : yogaLearn.enrol}: ${formatYogaPrice(price)} ${yogaLearn.perMonth}`}
        </button>
      )}

      <div aria-live="polite" className="mt-3 space-y-2 text-[0.9375rem]">
        {phase === "checking" && <p className="text-ink-soft">{yogaLearn.checkingPayment}</p>}
        {notice && <p className="text-forest-900">{notice}</p>}
        {phase === "confirming" && <p className="text-ink-soft">{yogaLearn.confirming}</p>}
        {phase === "slow" && <p className="text-forest-900">{yogaLearn.stillConfirming}</p>}
        {phase === "slowStopped" && <p className="text-forest-900">{yogaLearn.stillConfirmingStopped}</p>}
        {phase === "confirmed" && renew && <p className="text-forest-900">{yogaLearn.renewed}</p>}
        {phase === "confirmed" && !renew && (
          <p className="text-forest-900">
            {yogaLearn.confirmed.before}
            <a href={ctaHref} target="_blank" rel="noopener" className={linkClass}>
              {yogaLearn.contactUs}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {yogaLearn.confirmed.after}
          </p>
        )}
        {phase === "paidFailed" && <p role="alert" className="text-red-800">{yogaLearn.paidFailed}</p>}
        {paid && reference && (phase === "paidFailed" || phase === "slow" || phase === "slowStopped") && (
          <p className="text-ink-soft">{yogaLearn.paymentRef(reference)}</p>
        )}
        {error && (
          <p role="alert" className="text-red-800">
            {error}{" "}
            <button type="button" className={`min-h-11 cursor-pointer ${linkClass}`} onClick={openForm}>
              {yogaLearn.retry}
            </button>
          </p>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={(o) => !working && setDialogOpen(o)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white p-5 sm:max-w-md sm:p-6">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold leading-tight text-forest-900">
              {renew ? yogaLearn.form.renewTitle : yogaLearn.form.title}
            </DialogTitle>
            <DialogDescription className="text-[0.9375rem] text-ink-soft">
              {renew ? yogaLearn.form.renewDescription(courseTitle) : yogaLearn.form.description(courseTitle)}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} noValidate className="grid gap-4">
            {!renew && FIELDS.map((f) => {
              const id = `${formId}-${f.name}`;
              const err = fieldErrors[f.name];
              return (
                <div key={f.name}>
                  <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-forest-900">
                    {f.label}
                  </label>
                  <Input
                    {...f.attrs}
                    id={id}
                    ref={(el) => {
                      inputs.current[f.name] = el;
                    }}
                    name={f.name}
                    required
                    value={values?.[f.name] ?? ""}
                    aria-invalid={err ? true : undefined}
                    aria-describedby={err ? `${id}-error` : undefined}
                    disabled={working}
                    onChange={(e) => {
                      setValues((v) => ({ ...(v ?? { name: "", email: "", phone: "" }), [f.name]: e.target.value }));
                      // Typing in a field clears its error; the next submit judges it again.
                      setFieldErrors((errs) => (errs[f.name] ? { ...errs, [f.name]: undefined } : errs));
                    }}
                    className={inputClass}
                  />
                  {err && (
                    <p id={`${id}-error`} className="mt-1.5 text-sm text-red-800">
                      {err}
                    </p>
                  )}
                </div>
              );
            })}
            <div>
              <label htmlFor={`${formId}-months`} className="mb-1.5 block text-sm font-medium text-forest-900">
                {yogaLearn.form.months}
              </label>
              <select
                id={`${formId}-months`}
                name="months"
                value={months}
                disabled={working}
                aria-describedby={`${formId}-months-hint`}
                onChange={(e) => setMonths(Number(e.target.value))}
                className="h-12 w-full cursor-pointer rounded-xl border border-forest-900/25 bg-white px-4 text-base text-forest-900 focus-visible:border-gold-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {YOGA_MONTH_CHOICES.map((n) => (
                  <option key={n} value={n}>
                    {`${yogaLearn.form.monthOption(n)}: ${formatYogaPrice(price * n)}`}
                  </option>
                ))}
              </select>
              <p id={`${formId}-months-hint`} className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                {yogaLearn.form.monthsHint}
              </p>
            </div>
            {!renew && (
              <label className="flex min-h-11 cursor-pointer items-start gap-2.5 text-sm leading-snug text-forest-950">
                <input
                  type="checkbox"
                  name="whatsappUpdates"
                  checked={whatsappUpdates}
                  onChange={(e) => setWhatsappUpdates(e.target.checked)}
                  disabled={working}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold-700"
                />
                <span>{consentCopy.updates}</span>
              </label>
            )}
            {!renew && <p className="text-sm leading-relaxed text-ink-soft">{yogaLearn.form.share}</p>}
            {formError && (
              <p role="alert" className="text-[0.9375rem] text-red-800">
                {formError}
              </p>
            )}
            <button type="submit" className={buttonClass} disabled={working}>
              {working ? yogaLearn.form.paying : yogaLearn.form.pay(formatYogaPrice(price * months))}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
