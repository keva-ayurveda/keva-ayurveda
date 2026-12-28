"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, CircleCheck } from "lucide-react";
import { engagement } from "@store/analytics";
import { INPUT_ATTRS } from "@store/core";
import {
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { MOBILE_INPUT_MAX } from "@/components/store/checkout/india";
import { clinics } from "@/content/branches";
import { enquiryCopy as copy } from "@/content/enquiry";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import {
  COUNTRY_CODES,
  EMPTY_ENQUIRY,
  ENQUIRY_MESSAGE_MAX,
  enquiryWhatsappHref,
  toEnquiryInput,
  type EnquiryTag,
  typedPhone,
  validateEnquiry,
  type EnquiryValues,
} from "@/lib/enquiry-popup";
import { storeApi } from "@/lib/store";

const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
/** The popup's name in the analytics events. */
const FORM = "enquiry_popup";
/** How long the thank-you stays before the popup closes itself. */
const DONE_CLOSE_MS = 2500;

type Status = "idle" | "sending" | "done" | "invalid" | "failed";

/** Field order on screen, so focus goes to the first one that needs fixing. */
const FIELD_ORDER = ["name", "phone", "message", "consent"] as const;

/** One look for every box in the popup: placeholder inside, no label above (Keva, 25 Dec 2026). */
const box =
  "h-12 w-full min-w-0 rounded-md border border-forest-900/12 bg-transparent text-base text-forest-950 transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-forest-900/25";
const focusRing =
  "focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30";
const invalidBox = "border-destructive hover:border-destructive";

/** The error under a field: always one line high, so showing it never moves the form. */
function ErrorLine({
  id,
  text,
  className,
}: {
  id: string;
  text?: string;
  className?: string;
}) {
  return (
    <p
      id={id}
      className={cn(
        "mt-0.5 h-4 truncate px-4 text-xs sm:mt-1 leading-4 text-destructive",
        className,
      )}
    >
      {text}
    </p>
  );
}

/**
 * The popup's short enquiry form: name and mobile, with the nearest clinic and a question both optional, and the two
 * consent tick boxes (consent, Keva-owned, see CONSENT.md). Saved through POST /v1/appointments as an enquiry, so the
 * admin lists it under Enquiries. If the API can't take it, the details go to WhatsApp instead so nothing is lost.
 */
export function EnquiryDialog({
  message,
  tag,
  onDone,
}: {
  message: string;
  /** Hidden label sent with the enquiry (swarnabindu dates enquiry; see SWARNABINDU.md). */
  tag?: EnquiryTag;
  onDone: () => void;
}) {
  const [values, setValues] = useState<EnquiryValues>({
    ...EMPTY_ENQUIRY,
    message,
  });
  const [errors, setErrors] = useState<ReturnType<typeof validateEnquiry>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [fallbackHref, setFallbackHref] = useState("");
  const honeypot = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);

  const set =
    <K extends keyof EnquiryValues>(key: K) =>
    (value: EnquiryValues[K]) => {
      setValues((v) => ({ ...v, [key]: value }));
      setErrors((e) => ({ ...e, [key]: undefined }));
    };

  useEffect(() => {
    if (status !== "done") return;
    const t = setTimeout(onDone, DONE_CLOSE_MS);
    return () => clearTimeout(t);
  }, [status, onDone]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const found = validateEnquiry(values);
    setErrors(found);
    const first = FIELD_ORDER.find((field) => found[field]);
    if (first) {
      // The first field that needs fixing takes focus, as on the booking form.
      const el = form.current?.elements.namedItem(first);
      (el instanceof RadioNodeList ? (el[0] as HTMLElement | undefined) : (el as HTMLElement | null))?.focus();
      return;
    }
    setStatus("sending");
    try {
      await storeApi.appointments.create(
        toEnquiryInput(values, honeypot.current?.value ?? "", tag),
      );
      engagement.appointmentRequested({
        via: "website",
        form: FORM,
        location: values.clinic || undefined,
      });
      setStatus("done");
    } catch (err) {
      if ((err as { status?: number }).status === 400) {
        engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
        setStatus("invalid");
        return;
      }
      // Bookings switched off, rate limited or offline: hand the details to WhatsApp so the enquiry isn't lost.
      engagement.appointmentRequestFailed({
        reason: "unavailable",
        form: FORM,
      });
      setFallbackHref(enquiryWhatsappHref(values, WHATSAPP_DIGITS));
      setStatus("failed");
    }
  }

  const f = copy.fields;
  /** Name and mobile filled in and valid, and the consent box ticked: the button stays off until then (Keva, 26 Dec 2026). */
  const complete = Object.keys(validateEnquiry(values)).length === 0;
  return (
    <DialogContent
      // Focus the heading, not the first field: an unasked-for popup must not throw the phone keyboard up.
      initialFocus={title}
      closeClassName="top-3 right-3 sm:top-4 sm:right-4 [&_svg:not([class*='size-'])]:size-6"
      className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-2xl bg-ivory p-6 text-forest-950 sm:max-w-2xl sm:p-8"
    >
      {status === "done" ? (
        <div
          role="status"
          className="flex flex-col items-center py-6 text-center"
        >
          <CircleCheck aria-hidden className="size-14 text-forest-700" />
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="mt-4 font-display text-2xl font-semibold outline-none"
          >
            {copy.done.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">
            {copy.done.text}
          </DialogDescription>
        </div>
      ) : (
        <>
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="pr-10 font-display text-2xl font-semibold leading-tight outline-none sm:text-3xl"
          >
            {copy.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">
            {copy.intro}
          </DialogDescription>

          <form
            ref={form}
            noValidate
            onSubmit={onSubmit}
            onFocus={() => {
              if (started.current) return;
              started.current = true;
              engagement.appointmentFormStarted({ form: FORM });
            }}
            className="mt-4 grid gap-x-4 gap-y-0 sm:grid-cols-2 sm:gap-y-1"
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
            <div>
              <div className="relative">
                <label htmlFor="enquiry-name" className="sr-only">
                  {f.name.label}
                </label>
                <input
                  {...INPUT_ATTRS.personName}
                  id="enquiry-name"
                  name="name"
                  required
                  placeholder={f.name.placeholder}
                  value={values.name}
                  onChange={(e) => set("name")(e.target.value)}
                  aria-invalid={!!errors.name || undefined}
                  aria-describedby="enquiry-name-error"
                  className={cn(
                    box,
                    focusRing,
                    "px-4",
                    errors.name && invalidBox,
                  )}
                />
              </div>
              <ErrorLine id="enquiry-name-error" text={errors.name} />
            </div>

            <div>
              {/* The country code sits inside the box: "+91" shows, the native list names each country. */}
              <div className="relative">
                <label htmlFor="enquiry-phone" className="sr-only">
                  {f.phone.label}
                </label>
                <div
                  className={cn(
                    box,
                    "flex items-stretch focus-within:border-gold-500 focus-within:ring-3 focus-within:ring-gold-500/30",
                    errors.phone && invalidBox,
                  )}
                >
                  <div className="relative flex shrink-0 items-center gap-1 border-r border-forest-900/15 pr-2.5 pl-4 text-ink-soft">
                    <span aria-hidden>+{values.country}</span>
                    <ChevronDown aria-hidden className="size-3.5" />
                    <select
                      aria-label={f.phone.country}
                      name="country"
                      value={values.country}
                      onChange={(e) => {
                        const country = e.target.value;
                        setValues((v) => ({
                          ...v,
                          country,
                          phone: typedPhone(v.phone, country),
                        }));
                        setErrors((er) => ({ ...er, phone: undefined }));
                      }}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} (+{c.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    {...(values.country === "91" ? INPUT_ATTRS.inMobile : INPUT_ATTRS.phone)}
                    id="enquiry-phone"
                    name="phone"
                    required
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={MOBILE_INPUT_MAX}
                    placeholder={
                      values.country === "91"
                        ? f.phone.placeholder
                        : f.phone.placeholderIntl
                    }
                    value={values.phone}
                    onChange={(e) =>
                      set("phone")(typedPhone(e.target.value, values.country))
                    }
                    aria-invalid={!!errors.phone || undefined}
                    aria-describedby="enquiry-phone-error"
                    className="min-w-0 flex-1 rounded-r-md bg-transparent px-3 text-base text-forest-950 placeholder:text-ink-soft/70 focus:outline-none"
                  />
                </div>
              </div>
              <ErrorLine id="enquiry-phone-error" text={errors.phone} />
            </div>

            <div className="relative">
              <label htmlFor="enquiry-clinic" className="sr-only">
                {f.clinic.label}
              </label>
              <select
                id="enquiry-clinic"
                name="clinic"
                value={values.clinic}
                onChange={(e) => set("clinic")(e.target.value)}
                className={cn(
                  box,
                  focusRing,
                  "cursor-pointer appearance-none pr-10 pl-4",
                  !values.clinic && "text-ink-soft/70",
                )}
              >
                <option value="">{f.clinic.empty}</option>
                {clinics.map((c) => (
                  <option
                    key={c.name}
                    value={c.name}
                    className="text-forest-950"
                  >
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-soft"
              />
            </div>

            {/* Beside the clinic from small screens up; under it on phones. */}
            <div className="relative max-sm:mt-2.5">
              <label htmlFor="enquiry-message" className="sr-only">
                {f.message.label}
              </label>
              <input
                id="enquiry-message"
                name="message"
                type="text"
                maxLength={ENQUIRY_MESSAGE_MAX}
                placeholder={f.message.placeholder}
                value={values.message}
                onChange={(e) => set("message")(e.target.value)}
                aria-invalid={!!errors.message || undefined}
                aria-describedby={errors.message ? "enquiry-message-error" : undefined}
                className={cn(box, focusRing, "px-4", errors.message && invalidBox)}
              />
              {/* Only when a pre-filled question is too long: the box caps typing, so this line is rare. */}
              {errors.message && <ErrorLine id="enquiry-message-error" text={errors.message} />}
            </div>

            {/* the two tick boxes, small and close together as on the booking form (Keva, 26 Dec 2026), set apart
                from the fields above; the first is needed to send, so it starts ticked. Its error line takes no room
                until it has something to say, so the second box sits right under the first. */}
            <div className="mt-6 space-y-1.5 sm:col-span-2">
              <div>
                <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-snug">
                  <input
                    type="checkbox"
                    name="consent"
                    aria-required
                    aria-invalid={!!errors.consent || undefined}
                    aria-describedby="enquiry-consent-error"
                    checked={values.consent}
                    onChange={(e) => set("consent")(e.target.checked)}
                    className="mt-px size-4 shrink-0 cursor-pointer accent-gold-700"
                  />
                  <span className="text-forest-950">{copy.consent}</span>
                </label>
                <ErrorLine
                  id="enquiry-consent-error"
                  text={errors.consent}
                  className="pl-[1.625rem] empty:hidden"
                />
              </div>
              <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-snug">
                <input
                  type="checkbox"
                  name="updates"
                  checked={values.updates}
                  onChange={(e) => set("updates")(e.target.checked)}
                  className="mt-px size-4 shrink-0 cursor-pointer accent-gold-700"
                />
                <span className="text-forest-950">{copy.updates}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={status === "sending" || !complete}
              className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-sage px-6 text-base font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/40 disabled:cursor-not-allowed disabled:opacity-70 sm:col-span-2 mt-4"
            >
              {status === "sending" ? copy.sending : copy.submit}
            </button>

            <p
              role="status"
              aria-live="polite"
              className="mt-2 text-center text-sm text-destructive empty:hidden sm:col-span-2"
            >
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
        </>
      )}
    </DialogContent>
  );
}
