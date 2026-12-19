"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleAlert, ShieldCheck } from "lucide-react";
import { engagement } from "@store/analytics";
import type { ConsultationConfig, ConsultationInput } from "@store/storefront-kit";
import { openRazorpay } from "@store/storefront-kit/react";
import { SelectField, TextField } from "@/components/store/checkout/form-field";
import { formatInr } from "@/components/store/cart/money";
import { CONCERNS, consultationCopy, HEARD_FROM, ONLINE_LOCATION, VISIT_TYPES } from "@/content/consultation";
import { clinics, site } from "@/content/site";
import { cn } from "@/lib/cn";
import {
  dateBounds,
  FIELD_ORDER,
  placementFrom,
  secondaryLabel,
  toConsultationInput,
  validateConsultation,
  whatsappHref,
  type ConsultationField,
  type ConsultationValues,
} from "@/lib/consultation";
import { BOOKINGS_ENABLED, storeApi } from "@/lib/store";
import { BookingDone, type DonePayment } from "./booking-done";
import { FeeBox, type FeeView } from "./fee-box";

/*
 * The booking form on /book-consultation (client module, see CONSULTATION.md).
 *
 * Two ways to finish: "Pay online" (POST /pay, then Razorpay Checkout, then /pay/verify) and "Book now" (POST /book).
 * The booking is saved before the payment window opens, so a dismissed or failed payment offers "Try again" (the same
 * booking, never a second charge) and "Book without paying" (/pay/release). With bookings off, or the config call
 * failing, the form hands the details to WhatsApp instead (name, phone, clinic and date only).
 *
 * book and pay allow 5 calls a minute per IP: each user action makes at most one call, and a second click while one
 * is running does nothing. Health data (concern, note, visit type) never reaches the URL or an analytics event.
 */

const copy = consultationCopy;
const FORM = "page";
const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
/** The site's link green (gold-700), as the shop checkout passes it to Razorpay. */
const RAZORPAY_THEME = "#3c6b22";

const EMPTY: ConsultationValues = {
  name: "",
  phone: "",
  email: "",
  visitType: "",
  concern: "",
  note: "",
  location: "",
  preferredDate: "",
  heardFrom: "",
};

/** What WhatsApp needs; the other fields are not sent there, so they are not asked for in that mode. */
const WHATSAPP_FIELDS: readonly ConsultationField[] = ["name", "phone", "location", "preferredDate"];

type Config = { kind: "loading" } | { kind: "whatsapp" } | ({ kind: "ready" } & ConsultationConfig);
type Busy = null | "pay" | "verify" | "book" | "release";
/** A saved booking whose payment is not finished: retry and release need its id and token (memory only). */
type Session = { appointmentId: string; token: string; amount: number };
/** Why the payment is unfinished. `stopped`: payment is not available any more, only "Book without paying". */
type Unfinished = "dismissed" | "failed" | "window" | "stopped";
type Done = { payment: DonePayment; name: string; location: string; preferredDate: string };

type ApiFailure = { status?: number; body?: { error?: string; fields?: unknown } };
const failureOf = (err: unknown): ApiFailure => (err && typeof err === "object" ? (err as ApiFailure) : {});

const noop = () => () => {};
const todayMin = () => dateBounds(new Date()).min;
const todayMax = () => dateBounds(new Date()).max;

const control =
  "w-full min-w-0 rounded-xl border border-forest-900/20 bg-white/80 px-4 text-base text-forest-950 shadow-[inset_0_1px_2px_rgb(13_31_23/0.04)] transition-[border-color,box-shadow] duration-200 placeholder:text-ink-soft/60 hover:border-forest-900/35 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-60";

const primaryBtn =
  "inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-sage px-6 text-base font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint disabled:cursor-wait disabled:opacity-70 sm:w-auto";
const secondaryBtn =
  "inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full border border-forest-900/25 bg-white/60 px-6 text-base font-semibold text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage disabled:cursor-wait disabled:opacity-70 sm:w-auto";

export function ConsultationForm() {
  const [values, setValues] = useState<ConsultationValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [config, setConfig] = useState<Config>(BOOKINGS_ENABLED ? { kind: "loading" } : { kind: "whatsapp" });
  const [paymentOff, setPaymentOff] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [unfinished, setUnfinished] = useState<Unfinished | null>(null);
  const [notice, setNotice] = useState("");
  const [fallbackHref, setFallbackHref] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const started = useRef(false);
  const opened = useRef(false);
  const requested = useRef(false);

  // Today in India time, read in the browser only: the page shell is prerendered at build time.
  const minDate = useSyncExternalStore(noop, todayMin, () => "");
  const maxDate = useSyncExternalStore(noop, todayMax, () => "");

  // `?from=` read once, for the "form opened" event only. It is a page-area name, never health data.
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    engagement.appointmentFormOpened({ placement: placementFrom(window.location.search) ?? "direct" });
  }, []);

  // Config in the browser, so the page builds with no API address. A failure hands over to WhatsApp.
  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    let live = true;
    storeApi.consultation
      .config()
      .then((c) => live && setConfig(c.bookingEnabled ? { kind: "ready", ...c } : { kind: "whatsapp" }))
      .catch(() => live && setConfig({ kind: "whatsapp" }));
    return () => {
      live = false;
    };
  }, []);

  // The payment window closed without paying: its trigger was disabled meanwhile, so put focus on "Try again".
  useEffect(() => {
    if (unfinished) actionsRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [unfinished]);

  const whatsappMode = config.kind === "whatsapp";
  const fees =
    config.kind === "ready" && config.paymentEnabled && config.clinicFee !== null && config.onlineFee !== null
      ? { clinicFee: config.clinicFee, onlineFee: config.onlineFee }
      : null;
  const payAvailable = !!fees && !paymentOff;
  const online = values.location === ONLINE_LOCATION;
  const feeView: FeeView | null =
    config.kind === "loading"
      ? { kind: "loading" }
      : whatsappMode
        ? null
        : payAvailable && fees
          ? { kind: "fees", ...fees }
          : { kind: "none", online };

  const set = (field: ConsultationField) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) {
      setErrors((e) => {
        const rest = { ...e };
        delete rest[field];
        return rest;
      });
    }
  };

  function focusField(field: string) {
    const el = formRef.current?.elements.namedItem(field);
    const target = el instanceof RadioNodeList ? (el[0] as HTMLElement | undefined) : (el as HTMLElement | null);
    target?.focus();
  }

  function showErrors(found: Record<string, string>) {
    setErrors(found);
    setNotice(copy.errors.summary);
    setFallbackHref("");
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) focusField(first);
  }

  /** Validated input, or null after showing the errors and moving focus to the first one. */
  function check(fields?: readonly ConsultationField[]): (ConsultationInput & { website: string }) | null {
    const all = validateConsultation(values);
    const found = fields ? Object.fromEntries(Object.entries(all).filter(([k]) => fields.includes(k as ConsultationField))) : all;
    if (Object.keys(found).length) {
      showErrors(found);
      return null;
    }
    setErrors({});
    return toConsultationInput(values, honeypot.current?.value ?? "");
  }

  function begin(next: Exclude<Busy, null>): boolean {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(next);
    setNotice("");
    setFallbackHref("");
    return true;
  }

  function end() {
    busyRef.current = false;
    setBusy(null);
  }

  function complete(payment: DonePayment) {
    end();
    if (!requested.current) {
      requested.current = true;
      engagement.appointmentRequested({ via: "website", form: FORM, location: values.location });
    }
    setSession(null);
    setUnfinished(null);
    setDone({ payment, name: values.name, location: values.location, preferredDate: values.preferredDate });
  }

  /** A 400 from the API: show its fields with this form's own messages. */
  function showApiFields(fields: unknown): boolean {
    const list = Array.isArray(fields) ? fields.filter((f): f is ConsultationField => FIELD_ORDER.includes(f)) : [];
    if (!list.length) return false;
    showErrors(Object.fromEntries(list.map((f) => [f, copy.errors[f]])));
    return true;
  }

  function offerWhatsapp(message: string) {
    setNotice(message);
    setFallbackHref(whatsappHref(values, WHATSAPP_DIGITS));
  }

  async function pay() {
    const input = check();
    if (!input || !begin("pay")) return;
    setUnfinished(null);
    let result;
    try {
      result = await storeApi.consultation.pay(input, session ?? undefined);
    } catch (err) {
      end();
      payFailed(failureOf(err));
      return;
    }
    if (result.status === "paid") return complete({ kind: "paid", amount: session?.amount ?? fees?.onlineFee ?? 0 });
    if (result.status !== "pay") return complete({ kind: "later" }); // filled honeypot: a silent success

    // The amount shown from here on is this order's own amount, not the fee from config.
    const current: Session = { appointmentId: result.appointmentId, token: result.token, amount: result.amount };
    setSession(current);
    let declined = false;
    const outcome = await openRazorpay({
      keyId: result.keyId,
      orderId: result.orderId,
      amount: result.amount,
      currency: result.currency,
      name: site.name,
      description: copy.meta.title,
      themeColor: RAZORPAY_THEME,
      prefill: { name: input.name, email: input.email, contact: input.phone },
      onFailed: () => {
        declined = true;
      },
    });

    if (outcome.status === "paid") {
      setBusy("verify");
      try {
        await storeApi.consultation.verify(outcome.payment);
        complete({ kind: "paid", amount: current.amount });
      } catch (err) {
        const { status, body } = failureOf(err);
        // The server also confirms by webhook: offline, rate limited, a gateway hiccup or not yet captured is
        // "received, confirming". A refused signature or amount is left for staff to check.
        const refused = status === 400 || status === 404 || (status === 409 && body?.error === "mismatch");
        complete({ kind: refused ? "check" : "confirming" });
      }
      return;
    }
    end();
    setUnfinished(outcome.status === "unavailable" ? "window" : declined ? "failed" : "dismissed");
  }

  function payFailed({ status, body }: ApiFailure) {
    if (status === 429) return setNotice(copy.status.rateLimited);
    if (status === 400 && showApiFields(body?.fields)) {
      engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
      return;
    }
    if (status === undefined) {
      // No answer at all. With a saved booking, let them try again; without one, WhatsApp keeps the request.
      if (session) return setNotice(copy.status.offline);
      engagement.appointmentRequestFailed({ reason: "unavailable", form: FORM });
      return offerWhatsapp(copy.status.offline);
    }
    if (session) {
      // The booking exists (payment switched off, gateway down, an earlier payment to check): finish without paying.
      setUnfinished("stopped");
      return;
    }
    // Nothing was saved (payments off, fees not set, gateway down): offer "Book now" instead.
    setPaymentOff(true);
    setNotice(copy.status.paymentOff);
  }

  async function book() {
    const input = check();
    if (!input || !begin("book")) return;
    try {
      await storeApi.consultation.book(input);
      complete({ kind: "later" });
    } catch (err) {
      end();
      const { status, body } = failureOf(err);
      if (status === 429) return setNotice(copy.status.rateLimited);
      if (status === 400 && showApiFields(body?.fields)) {
        engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
        return;
      }
      // Bookings switched off (404), the server down or offline: hand over to WhatsApp with one tap.
      engagement.appointmentRequestFailed({ reason: "unavailable", form: FORM });
      offerWhatsapp(copy.status.unavailable);
    }
  }

  async function release() {
    if (!session || !begin("release")) return;
    try {
      await storeApi.consultation.release({ appointmentId: session.appointmentId, token: session.token });
      complete({ kind: "later" });
    } catch (err) {
      const { status } = failureOf(err);
      if (status === 429) {
        end();
        return setNotice(copy.status.rateLimited);
      }
      if (status === undefined) {
        end();
        return setNotice(copy.status.offline);
      }
      // The booking was saved before payment; the front desk has it whatever this answer says.
      complete({ kind: "later" });
    }
  }

  function sendWhatsapp() {
    if (!check(WHATSAPP_FIELDS)) return;
    const href = whatsappHref(values, WHATSAPP_DIGITS);
    // Opened in the click handler itself, so the browser does not block the new tab. The link stays below too.
    window.open(href, "_blank", "noopener,noreferrer");
    if (!requested.current) {
      requested.current = true;
      engagement.appointmentRequested({ via: "whatsapp", form: FORM, location: values.location });
    }
    setNotice(copy.status.whatsappOpening);
    setFallbackHref(href);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current) return;
    if (whatsappMode) return sendWhatsapp();
    if (config.kind === "loading") return;
    if (session) return unfinished === "stopped" ? void release() : void pay();
    return payAvailable ? void pay() : void book();
  }

  function onStart() {
    if (started.current) return;
    started.current = true;
    engagement.appointmentFormStarted({ form: FORM });
  }

  if (done) return <BookingDone {...done} />;

  const unfinishedMessage =
    unfinished === "failed"
      ? copy.status.paymentFailed
      : unfinished === "window"
        ? copy.status.paymentWindowFailed
        : unfinished === "stopped"
          ? copy.status.paymentStopped
          : unfinished === "dismissed"
            ? copy.status.paymentNotCompleted
            : "";
  const statusText = notice || unfinishedMessage;
  const payAmount = session?.amount ?? fees?.onlineFee;
  const sending = busy === "book" || busy === "release";
  const f = copy.fields;
  const locked = !!session;

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={onSubmit}
      onFocus={onStart}
      aria-labelledby="consultation-form-title"
      aria-busy={busy !== null || undefined}
      className="relative rounded-[1.75rem] border border-forest-900/10 bg-white/75 p-5 shadow-soft sm:p-8"
    >
      <h2 id="consultation-form-title" className="font-display text-2xl font-semibold text-forest-900">
        {copy.formTitle}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{copy.requiredNote}</p>

      {/* Honeypot: hidden from people, bots fill it and the API quietly drops the request. */}
      <input
        ref={honeypot}
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        defaultValue=""
        className="absolute -left-[9999px] h-px w-px opacity-0"
      />

      <fieldset disabled={locked} className="mt-6 grid min-w-0 gap-5 sm:grid-cols-2">
        <legend className="sr-only">{copy.formTitle}</legend>
        {locked && <p className="text-sm text-ink-soft sm:col-span-2">{copy.status.detailsLocked}</p>}
        <TextField
          label={`${f.name.label} *`}
          name="name"
          autoComplete="name"
          maxLength={80}
          placeholder={f.name.placeholder}
          value={values.name}
          onChange={(e) => set("name")(e.target.value)}
          error={errors.name}
          className="sm:col-span-2"
        />
        <TextField
          label={`${f.phone.label} *`}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={32}
          value={values.phone}
          onChange={(e) => set("phone")(e.target.value)}
          error={errors.phone}
          hint={f.phone.hint}
        />
        <TextField
          label={f.email.label}
          optional
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={254}
          value={values.email}
          onChange={(e) => set("email")(e.target.value)}
          error={errors.email}
          hint={f.email.hint}
        />

        {!whatsappMode && (
          <VisitType value={values.visitType} onChange={set("visitType")} error={errors.visitType} />
        )}

        {!whatsappMode && (
          <SelectField
            label={`${f.concern.label} *`}
            name="concern"
            value={values.concern}
            onChange={(e) => set("concern")(e.target.value)}
            error={errors.concern}
            className="sm:col-span-2"
          >
            <option value="" disabled>
              {f.concern.placeholder}
            </option>
            {CONCERNS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectField>
        )}

        <SelectField
          label={`${f.location.label} *`}
          name="location"
          value={values.location}
          onChange={(e) => set("location")(e.target.value)}
          error={errors.location}
        >
          <option value="" disabled>
            {f.location.placeholder}
          </option>
          {clinics.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label={`${f.preferredDate.label} *`}
          name="preferredDate"
          type="date"
          min={minDate || undefined}
          max={maxDate || undefined}
          value={values.preferredDate}
          onChange={(e) => set("preferredDate")(e.target.value)}
          error={errors.preferredDate}
          hint={f.preferredDate.hint}
        />

        {!whatsappMode && (
          <Note value={values.note} onChange={set("note")} error={errors.note} />
        )}

        {!whatsappMode && (
          <SelectField
            label={f.heardFrom.label}
            optional
            name="heardFrom"
            value={values.heardFrom}
            onChange={(e) => set("heardFrom")(e.target.value)}
            error={errors.heardFrom}
            className="sm:col-span-2"
          >
            <option value="">{f.heardFrom.placeholder}</option>
            {HEARD_FROM.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </SelectField>
        )}
      </fieldset>

      <div className="mt-8 border-t border-forest-900/10 pt-6">
        {whatsappMode ? (
          <p className="rounded-2xl border border-forest-900/10 bg-sage-100/50 px-5 py-4 text-sm leading-relaxed text-forest-950">
            {copy.status.whatsappMode}
          </p>
        ) : (
          feeView && <FeeBox view={feeView} />
        )}

        <div ref={actionsRef} className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {whatsappMode ? (
            <button type="submit" className={primaryBtn}>
              {copy.actions.whatsapp}
            </button>
          ) : session ? (
            <>
              {unfinished !== "stopped" && (
                <button type="submit" disabled={busy !== null} className={primaryBtn}>
                  {busy === "pay" ? copy.actions.opening : busy === "verify" ? copy.actions.confirming : copy.actions.tryAgain}
                </button>
              )}
              <button
                type={unfinished === "stopped" ? "submit" : "button"}
                onClick={unfinished === "stopped" ? undefined : () => void release()}
                disabled={busy !== null}
                className={unfinished === "stopped" ? primaryBtn : secondaryBtn}
              >
                {sending ? copy.actions.sending : copy.actions.bookWithoutPaying}
              </button>
            </>
          ) : payAvailable ? (
            <>
              <button type="submit" disabled={busy !== null} className={primaryBtn}>
                {busy === "pay"
                  ? copy.actions.opening
                  : busy === "verify"
                    ? copy.actions.confirming
                    : payAmount
                      ? copy.actions.pay(formatInr(payAmount))
                      : copy.actions.payNoAmount}
              </button>
              <button type="button" onClick={() => void book()} disabled={busy !== null} className={secondaryBtn}>
                {sending ? copy.actions.sending : secondaryLabel(values.location)}
              </button>
            </>
          ) : (
            <button type="submit" disabled={busy !== null || config.kind === "loading"} className={primaryBtn}>
              {sending ? copy.actions.sending : secondaryLabel(values.location)}
            </button>
          )}
        </div>

        {payAvailable && (
          <p className="mt-4 flex items-start gap-1.5 text-xs leading-relaxed text-ink-soft">
            <ShieldCheck aria-hidden strokeWidth={1.75} className="mt-px size-3.5 shrink-0" />
            {copy.fee.secure}
          </p>
        )}

        <p role="status" aria-live="polite" className="mt-4 min-h-6 text-sm leading-relaxed text-forest-950">
          {statusText}
          {fallbackHref && (
            <>
              {" "}
              <a
                href={fallbackHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center font-semibold text-gold-700 underline underline-offset-2"
              >
                {copy.status.whatsappInstead}
              </a>
            </>
          )}
        </p>
      </div>
    </form>
  );
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

/** New consultation or follow-up: two native radios as large tap targets, in a radiogroup that carries the error. */
function VisitType({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  const labelId = `${id}-label`;
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      aria-required
      aria-invalid={!!error || undefined}
      aria-describedby={error ? errorId : undefined}
      className="min-w-0 sm:col-span-2"
    >
      <p id={labelId} className="mb-1.5 block text-sm font-medium text-forest-950">
        {copy.fields.visitType.label} *
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {VISIT_TYPES.map((t) => (
          <label
            key={t.value}
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border bg-white/80 px-4 text-base text-forest-950 transition-colors duration-200 hover:border-forest-900/35 has-[:checked]:border-gold-500 has-[:checked]:bg-sage-100/60 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-gold-500/30 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
              error ? "border-destructive" : "border-forest-900/20",
            )}
          >
            <input
              type="radio"
              name="visitType"
              value={t.value}
              checked={value === t.value}
              onChange={() => onChange(t.value)}
              aria-describedby={error ? errorId : undefined}
              className="size-5 shrink-0 cursor-pointer accent-[#3c6b22] focus:outline-none"
            />
            {t.label}
          </label>
        ))}
      </div>
      {error && <FieldError id={errorId} message={error} />}
    </div>
  );
}

function Note({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className="sm:col-span-2">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-forest-950">
        {copy.fields.note.label}
        <span className="font-normal text-ink-soft"> (optional)</span>
      </label>
      <textarea
        id={id}
        name="note"
        rows={4}
        maxLength={500}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? errorId : hintId}
        className={cn(control, "min-h-28 resize-y py-3")}
      />
      {error ? (
        <FieldError id={errorId} message={error} />
      ) : (
        <p id={hintId} className="mt-1.5 text-sm text-ink-soft">
          {copy.fields.note.hint}
        </p>
      )}
    </div>
  );
}
