"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleCheck, Timer } from "lucide-react";
import { engagement } from "@store/analytics";
import { useAuth } from "@store/storefront-kit/react";
import { SelectField, TextField } from "@/components/store/checkout/form-field";
import { typedMobile } from "@/components/store/checkout/india";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { clinics } from "@/content/branches";
import { CONCERNS, consultationCopy as copy, ONLINE_LOCATION } from "@/content/consultation";
import { bookingPopupCopy as popup } from "@/content/enquiry";
import { site } from "@/content/site";
import {
  dateBounds,
  failureOf,
  FIELD_ORDER,
  toConsultationInput,
  validateConsultation,
  whatsappHref,
  type ConsultationField,
  type ConsultationValues,
} from "@/lib/consultation";
import { track } from "@/lib/journey";
import { storeApi } from "@/lib/store";

const FORM = "booking_popup";
const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
/** Clinic visits only, as on the booking page. */
const CLINICS = clinics.filter((c) => c.name !== ONLINE_LOCATION);
const noop = () => () => {};
const todayMin = () => dateBounds(new Date()).min;
const todayMax = () => dateBounds(new Date()).max;

type Status = "idle" | "sending" | "done" | "failed";

/**
 * The booking popup's form: every field the booking page asks for (name, mobile, email, new or follow-up, concern,
 * clinic, preferred date, the two tick boxes), checked by the same rules and saved by the same call
 * (POST /v1/consultation/book), so the admin lists it with the page's bookings. No payment here: it books, and the
 * team calls to confirm the time. If the API cannot take it, the details go to WhatsApp instead.
 *
 * `about`: what a page button's popup is about; it picks the matching concern when there is one.
 */
export function BookingDialog({ about, onDone }: { about: string; onDone: () => void }) {
  const { accessToken } = useAuth();
  const match = CONCERNS.find((c) => about && c.toLowerCase() === about.toLowerCase()) ?? "";
  const [values, setValues] = useState<ConsultationValues>({
    name: "",
    phone: "",
    email: "",
    // The popup does not ask new or follow-up (Keva, Dec 2026): it is sent as a new consultation, and the
    // clinic sets it right when they call. The full form on /book-consultation still asks.
    visitType: "new",
    concern: match,
    location: "",
    preferredDate: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [contactConsent, setContactConsent] = useState(true);
  const [whatsappUpdates, setWhatsappUpdates] = useState(true);
  const [status, setStatus] = useState<Status>("idle");
  const [notice, setNotice] = useState("");
  const [fallbackHref, setFallbackHref] = useState("");
  const [booked, setBooked] = useState<ConsultationValues | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const started = useRef(false);

  const minDate = useSyncExternalStore(noop, todayMin, () => "");
  const maxDate = useSyncExternalStore(noop, todayMax, () => "");

  const set = (field: ConsultationField) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => {
      if (!e[field]) return e;
      const rest = { ...e };
      delete rest[field];
      return rest;
    });
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const found: Record<string, string> = { ...validateConsultation(values) };
    if (!contactConsent) found.contactConsent = copy.contactConsent.required;
    setErrors(found);
    setFallbackHref("");
    if (Object.keys(found).length) {
      setNotice(copy.errors.summary);
      const first = [...FIELD_ORDER, "contactConsent"].find((f) => found[f]);
      const el = first ? formRef.current?.elements.namedItem(first) : null;
      (el instanceof RadioNodeList ? (el[0] as HTMLElement | undefined) : (el as HTMLElement | null))?.focus();
      return;
    }
    setNotice("");
    setStatus("sending");
    try {
      await storeApi.consultation.book(
        toConsultationInput(values, honeypot.current?.value ?? "", whatsappUpdates, contactConsent),
        accessToken ?? undefined,
      );
      track("consultation_booked_without_payment", { had_payment_attempt: false });
      engagement.appointmentRequested({ via: "website", form: FORM, location: values.location || undefined });
      setBooked(values);
      setStatus("done");
    } catch (err) {
      const { status: code } = failureOf(err);
      setStatus("failed");
      if (code === 429) {
        setNotice(copy.status.rateLimited);
        return;
      }
      // Bookings off, the server down or offline: one tap sends the details on WhatsApp, so nothing is lost.
      engagement.appointmentRequestFailed({ reason: code === 400 ? "invalid" : "unavailable", form: FORM });
      setNotice(copy.status.unavailable);
      setFallbackHref(whatsappHref(values, WHATSAPP_DIGITS));
    }
  }

  const f = copy.fields;
  const sending = status === "sending";

  return (
    <DialogContent
      // Focus the heading, not the first field: an unasked-for popup must not throw the phone keyboard up.
      initialFocus={title}
      className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-3xl bg-ivory p-6 text-forest-950 sm:max-w-2xl sm:p-8"
    >
      {status === "done" && booked ? (
        <div role="status" className="flex flex-col items-center py-4 text-center">
          <CircleCheck aria-hidden className="size-14 text-forest-700" />
          <DialogTitle ref={title} tabIndex={-1} className="mt-4 font-display text-2xl font-semibold leading-tight outline-none">
            {copy.done.title(booked.name.trim().split(/\s+/)[0] ?? "")}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">{copy.done.next}</DialogDescription>
          <dl className="mt-5 grid w-full gap-3 rounded-2xl bg-sage-100/60 p-4 text-left text-sm sm:grid-cols-2">
            <div>
              <dt className="text-ink-soft">{copy.done.where}</dt>
              <dd className="font-semibold text-forest-950">{booked.location}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">{copy.done.when}</dt>
              <dd className="font-semibold text-forest-950">
                {new Date(`${booked.preferredDate}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={onDone}
            className="mt-6 inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-sage px-8 text-base font-semibold text-forest-950 transition-colors duration-200 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
          >
            {popup.close}
          </button>
        </div>
      ) : (
        <>
          <DialogTitle ref={title} tabIndex={-1} className="pr-10 font-display text-2xl font-semibold leading-tight outline-none sm:text-3xl">
            {popup.title}{" "}
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-sage px-3 py-0.5 align-middle text-forest-950">
              <Timer aria-hidden className="size-5" />
              {popup.highlight}
            </span>
          </DialogTitle>
          <DialogDescription className="mt-3 text-base text-ink-soft">{popup.intro}</DialogDescription>

          <form
            ref={formRef}
            noValidate
            onSubmit={onSubmit}
            onFocus={() => {
              if (started.current) return;
              started.current = true;
              engagement.appointmentFormStarted({ form: FORM });
            }}
            aria-busy={sending || undefined}
            className="relative mt-6"
          >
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
            <fieldset disabled={sending} className="grid min-w-0 gap-4 sm:grid-cols-2 sm:gap-5">
              <legend className="sr-only">{copy.formTitle}</legend>
              <TextField
                label={`${f.name.label} *`}
                name="name"
                aria-required
                autoComplete="name"
                maxLength={80}
                placeholder={f.name.placeholder}
                value={values.name}
                onChange={(e) => set("name")(e.target.value)}
                error={errors.name}
              />
              <TextField
                label={`${f.phone.label} *`}
                prefix={f.phone.prefix}
                name="phone"
                aria-required
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder={f.phone.placeholder}
                value={values.phone}
                onChange={(e) => set("phone")(typedMobile(e.target.value))}
                error={errors.phone}
              />
              <TextField
                label={f.email.label}
                required={false}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={254}
                value={values.email}
                onChange={(e) => set("email")(e.target.value)}
                error={errors.email}
              />
              <SelectField
                label={`${f.concern.label} *`}
                name="concern"
                aria-required
                value={values.concern}
                onChange={(e) => set("concern")(e.target.value)}
                error={errors.concern}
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
              <SelectField
                label={`${f.location.label} *`}
                name="location"
                aria-required
                value={values.location}
                onChange={(e) => set("location")(e.target.value)}
                error={errors.location}
              >
                <option value="" disabled>
                  {f.location.placeholder}
                </option>
                {CLINICS.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={`${f.preferredDate.label} *`}
                name="preferredDate"
                aria-required
                type="date"
                min={minDate || undefined}
                max={maxDate || undefined}
                value={values.preferredDate}
                onChange={(e) => set("preferredDate")(e.target.value)}
                error={errors.preferredDate}
              />

              <div className="space-y-3 rounded-2xl bg-sage-100/50 p-4 sm:col-span-2">
                <div>
                  <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug">
                    <input
                      type="checkbox"
                      name="contactConsent"
                      aria-required
                      aria-invalid={!!errors.contactConsent || undefined}
                      aria-describedby={errors.contactConsent ? "popup-consent-error" : undefined}
                      checked={contactConsent}
                      onChange={(e) => {
                        setContactConsent(e.target.checked);
                        if (e.target.checked)
                          setErrors((prev) => {
                            const next = { ...prev };
                            delete next.contactConsent;
                            return next;
                          });
                      }}
                      className="mt-0.5 size-5 shrink-0 cursor-pointer accent-gold-700"
                    />
                    <span className="text-forest-950">{copy.contactConsent.label} *</span>
                  </label>
                  {errors.contactConsent && (
                    <p id="popup-consent-error" className="mt-1.5 pl-8 text-sm text-destructive">
                      {errors.contactConsent}
                    </p>
                  )}
                </div>
                <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug">
                  <input
                    type="checkbox"
                    name="whatsappUpdates"
                    checked={whatsappUpdates}
                    onChange={(e) => setWhatsappUpdates(e.target.checked)}
                    className="mt-0.5 size-5 shrink-0 cursor-pointer accent-gold-700"
                  />
                  <span className="text-forest-950">{copy.whatsappUpdates.label}</span>
                </label>
              </div>
            </fieldset>

            <p role="status" aria-live="polite" className="mt-4 min-h-5 text-sm text-destructive empty:hidden">
              {notice}
            </p>
            {fallbackHref && (
              <a
                href={fallbackHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center font-semibold text-gold-700 underline-offset-4 hover:underline"
              >
                {popup.whatsapp}
              </a>
            )}

            <button
              type="submit"
              disabled={sending}
              className="mt-5 inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-sage px-6 text-base font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/40 disabled:cursor-wait disabled:opacity-70"
            >
              {sending ? copy.actions.sending : popup.submit}
            </button>
          </form>
        </>
      )}
    </DialogContent>
  );
}
