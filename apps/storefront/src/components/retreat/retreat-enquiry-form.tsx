"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { engagement } from "@store/analytics";
import { INPUT_ATTRS } from "@store/core";
import { SelectField, TextField } from "@/components/store/checkout/form-field";
import { MOBILE_INPUT_MAX, typedMobile } from "@/components/store/checkout/india";
import { retreatForm as copy } from "@/content/retreat";
import { site } from "@/content/site";
import {
  EMPTY_RETREAT,
  retreatWhatsappHref,
  toRetreatInput,
  validateRetreat,
  type RetreatValues,
} from "@/lib/retreat-enquiry";
import { BOOKINGS_ENABLED, storeApi } from "@/lib/store";

const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
const FORM = "retreat_enquiry";

type Status = "idle" | "sending" | "done" | "invalid" | "failed";

/** Field order on screen, so focus goes to the first one that needs fixing. */
const FIELD_ORDER = ["name", "email", "phone", "consent"] as const;

/**
 * The retreat enquiry form: name, email and mobile, with the month, package and number of days the
 * visitor has in mind. Saved through POST /v1/appointments as an enquiry (lib/retreat-enquiry.ts).
 * When bookings are off or the request fails, the details go to WhatsApp so the enquiry is not lost.
 */
export function RetreatEnquiryForm({ className }: { className?: string }) {
  const [values, setValues] = useState<RetreatValues>(EMPTY_RETREAT);
  const [errors, setErrors] = useState<ReturnType<typeof validateRetreat>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [fallbackHref, setFallbackHref] = useState(() => retreatWhatsappHref(EMPTY_RETREAT, WHATSAPP_DIGITS));
  const honeypot = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const started = useRef(false);

  // Inline on the retreat page: on screen as soon as the page is, so "opened" is the page itself.
  useEffect(() => {
    engagement.appointmentFormOpened({ placement: "inline", form: FORM });
  }, []);

  const set =
    <K extends keyof RetreatValues>(key: K) =>
    (value: RetreatValues[K]) => {
      setValues((v) => ({ ...v, [key]: value }));
      setErrors((e) => ({ ...e, [key]: undefined }));
    };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const found = validateRetreat(values);
    setErrors(found);
    const first = FIELD_ORDER.find((field) => found[field]);
    if (first) {
      // The first field that needs fixing takes focus, as on the booking form.
      const el = form.current?.elements.namedItem(first);
      (el instanceof RadioNodeList ? (el[0] as HTMLElement | undefined) : (el as HTMLElement | null))?.focus();
      return;
    }
    setStatus("sending");
    if (!BOOKINGS_ENABLED) {
      engagement.appointmentRequestFailed({ reason: "unavailable", form: FORM });
      setFallbackHref(retreatWhatsappHref(values, WHATSAPP_DIGITS));
      setStatus("failed");
      return;
    }
    try {
      await storeApi.appointments.create(toRetreatInput(values, honeypot.current?.value ?? ""));
      engagement.appointmentRequested({ via: "website", form: FORM, location: copy.location });
      setStatus("done");
    } catch (err) {
      if ((err as { status?: number }).status === 400) {
        engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
        setStatus("invalid");
        return;
      }
      engagement.appointmentRequestFailed({ reason: "unavailable", form: FORM });
      setFallbackHref(retreatWhatsappHref(values, WHATSAPP_DIGITS));
      setStatus("failed");
    }
  }

  if (status === "done") {
    return (
      <div role="status" className={`flex flex-col items-center py-8 text-center ${className ?? ""}`}>
        <CircleCheck aria-hidden className="size-14 text-forest-700" />
        <p className="mt-4 font-display text-2xl font-semibold text-forest-950">{copy.done.title}</p>
        <p className="mt-2 text-base text-ink-soft">{copy.done.text}</p>
      </div>
    );
  }

  const f = copy.fields;
  /** Name, email and mobile filled in and valid, and the consent box ticked: the button stays off until then (Keva, 26 Dec 2026). */
  const complete = Object.keys(validateRetreat(values)).length === 0;
  return (
    <form
      ref={form}
      noValidate
      onSubmit={onSubmit}
      onFocus={() => {
        if (started.current) return;
        started.current = true;
        engagement.appointmentFormStarted({ form: FORM });
      }}
      className={`grid gap-3 sm:grid-cols-2 sm:gap-x-4 ${className ?? ""}`}
    >
      {/* Honeypot: hidden from people; bots fill it and the API quietly drops the request. */}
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
      <TextField
        {...INPUT_ATTRS.personName}
        compact
        label={`${f.name} *`}
        name="name"
        aria-required
        value={values.name}
        onChange={(e) => set("name")(e.target.value)}
        error={errors.name}
        className="sm:col-span-2"
      />
      <TextField
        {...INPUT_ATTRS.email}
        compact
        label={`${f.email} *`}
        name="email"
        aria-required
        value={values.email}
        onChange={(e) => set("email")(e.target.value)}
        error={errors.email}
        className="sm:col-span-2"
      />
      {/* Its own row: beside another field, the fixed +91 prefix left room for only 8 of the 10 digits. */}
      <TextField
        {...INPUT_ATTRS.inMobile}
        compact
        label={`${f.phone} *`}
        prefix="+91"
        name="phone"
        aria-required
        maxLength={MOBILE_INPUT_MAX}
        value={values.phone}
        onChange={(e) => set("phone")(typedMobile(e.target.value))}
        error={errors.phone}
        className="sm:col-span-2"
      />
      <SelectField compact label={f.month} required={false} name="month" value={values.month} onChange={(e) => set("month")(e.target.value)}>
        <option value="">{copy.placeholders.month}</option>
        {copy.months.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </SelectField>
      <SelectField compact label={f.days} required={false} name="days" value={values.days} onChange={(e) => set("days")(e.target.value)}>
        <option value="">{copy.placeholders.days}</option>
        {copy.days.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </SelectField>
      <SelectField
        compact
        label={f.package}
        required={false}
        name="package"
        className="sm:col-span-2"
        value={values.package}
        onChange={(e) => set("package")(e.target.value)}
      >
        <option value="">{copy.placeholders.package}</option>
        {copy.packages.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </SelectField>

      <div className="sm:col-span-2">
        <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-snug text-ink-soft">
          <input
            type="checkbox"
            name="consent"
            aria-required
            aria-invalid={!!errors.consent || undefined}
            aria-describedby={errors.consent ? "retreat-consent-error" : undefined}
            checked={values.consent}
            onChange={(e) => set("consent")(e.target.checked)}
            className="mt-px size-4 shrink-0 cursor-pointer accent-gold-700"
          />
          <span>{copy.consent} *</span>
        </label>
        {errors.consent && (
          <p id="retreat-consent-error" className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {errors.consent}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={status === "sending" || !complete}
        className="mt-1 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full bg-sage px-6 text-sm font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint focus-visible:ring-3 focus-visible:ring-gold-500/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70 sm:col-span-2"
      >
        {status === "sending" ? copy.sending : copy.submit}
      </button>

      <p role="status" aria-live="polite" className="text-center text-sm text-destructive empty:hidden sm:col-span-2">
        {status === "invalid" && copy.errors.invalid}
        {status === "failed" && (
          <>
            {copy.errors.failed}{" "}
            <a
              href={fallbackHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-forest-900 underline underline-offset-2"
            >
              {copy.errors.whatsapp}
            </a>
          </>
        )}
      </p>
    </form>
  );
}
