"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import { engagement } from "@store/analytics";
import { digitsOf, INPUT_ATTRS } from "@store/core";
import { CtaLink } from "@/components/ui/cta-link";
import { TextField, lineLabel } from "@/components/store/checkout/form-field";
import { MOBILE_INPUT_MAX, PIN_RE, typedMobile } from "@/components/store/checkout/india";
import { franchiseApplication as copy } from "@/content/franchise-application";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import {
  EMPTY_FRANCHISE,
  LONG_ANSWERS,
  LONG_ANSWER_MAX,
  franchiseFieldError,
  franchiseWhatsappHref,
  isIndia,
  latestBirthDate,
  toFranchiseInput,
  validateFranchise,
  type FranchiseErrors,
  type FranchiseField,
  type FranchiseValues,
} from "@/lib/franchise-application";
import { track } from "@/lib/journey";
import { API_URL, BOOKINGS_ENABLED, storeApi } from "@/lib/store";

/*
 * The franchise application form (client module, see FRANCHISE.md). Every field is checked against its rule
 * (lib/franchise-application.ts) as it is filled in, and again on "Enquire Now". A six-digit Indian PIN code
 * fills in the city and state. The form is saved through POST /v1/franchise-applications; once saved, the
 * page's opening and the form give way to the thank-you screen. When the API can't take it, the applicant's
 * contact details go to WhatsApp so the enquiry is not lost.
 */

const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
/** This form's name in analytics events (form_opened, form_started, form_submitted, form_failed). */
const FORM = "franchise_application";

type Status = "idle" | "sending" | "done" | "fix" | "invalid" | "failed";
type PinLookup = "idle" | "checking" | "found";

const areaControl =
  "min-h-24 w-full min-w-0 rounded-xl border border-forest-900/20 bg-white/80 px-4 pt-8 pb-3 text-base sm:pt-4 text-forest-950 shadow-[inset_0_1px_2px_rgb(13_31_23/0.04)] transition-[border-color,box-shadow] hover:border-forest-900/35 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20";

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

/** A labelled long answer, in the look of the checkout's text fields. */
function TextArea({
  label,
  error,
  value,
  onChange,
  onBlur,
  name,
}: {
  label: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  name: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="pt-2.5 sm:col-span-2">
      <div className="relative">
        <label htmlFor={id} className={lineLabel}>
          {label}
        </label>
        <textarea
        id={id}
        name={name}
        rows={3}
        maxLength={LONG_ANSWER_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? errorId : undefined}
        className={areaControl}
        />
      </div>
      {error && <FieldError id={errorId} message={error} />}
    </div>
  );
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <fieldset className="mt-6 min-w-0 border-t border-forest-900/10 pt-6 first-of-type:mt-0 first-of-type:border-t-0 first-of-type:pt-0">
      <legend className="float-left mb-5 w-full font-display text-xl font-semibold text-forest-900 sm:text-2xl">{heading}</legend>
      <div className="clear-both grid min-w-0 gap-3.5 sm:grid-cols-2 sm:gap-5">{children}</div>
    </fieldset>
  );
}

const REDIRECT_SECONDS = 5;

/**
 * The screen shown once the application is saved, laid out like the consultation booking's confirmation
 * (components/consultation/booking-done.tsx). Goes back to the home page by itself after a short countdown,
 * unless the applicant chooses to stay.
 */
function Thanks() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);

  const router = useRouter();
  const [secondsLeft, setSecondsLeft] = useState<number | null>(REDIRECT_SECONDS);
  useEffect(() => {
    if (secondsLeft === null) return;
    // The countdown ends itself (null) as it sends the visitor home, so a page that Next kept and shows again
    // later does not find a finished countdown and redirect a second time.
    const timer = setTimeout(() => {
      if (secondsLeft > 1) return setSecondsLeft(secondsLeft - 1);
      setSecondsLeft(null);
      router.push("/");
    }, 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, router]);

  return (
    <div className="flex flex-col items-center rounded-[1.75rem] border border-forest-900/10 bg-white/75 px-6 py-8 text-center shadow-soft sm:px-10 sm:py-14">
      <span className="flex size-24 items-center justify-center rounded-full bg-sage-100 text-gold-700 sm:size-28">
        <Check aria-hidden strokeWidth={2} className="size-12 sm:size-14" />
      </span>
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-6 max-w-2xl text-balance font-display text-2xl font-semibold text-forest-900 outline-none sm:text-3xl"
      >
        {copy.done.title}
      </h1>
      <p className="mt-3 max-w-xl leading-relaxed text-forest-950">{copy.done.text}</p>
      <CtaLink href="/" variant="outline" arrow={false} className="mt-8">
        {copy.done.home}
      </CtaLink>
      {secondsLeft !== null && (
        <p className="mt-3 text-sm text-ink-soft">
          {copy.done.redirect(Math.max(secondsLeft, 0))}{" "}
          <button
            type="button"
            onClick={() => setSecondsLeft(null)}
            className="inline-flex min-h-11 cursor-pointer items-center font-medium text-gold-700 underline underline-offset-2 hover:text-forest-950"
          >
            {copy.done.stay}
          </button>
        </p>
      )}
    </div>
  );
}

/**
 * The form, started fresh each time the page is opened after an application was sent. Next keeps a page's state
 * while the visitor is elsewhere on the site, so without this the old thank-you screen (its countdown at zero)
 * would come back and send them straight home again. Effects run again whenever the page is shown again, which
 * is when the sent form is swapped for a new one. A half-filled form that was never sent is kept.
 */
export function FranchiseApplicationForm({ intro }: { intro: ReactNode }) {
  const [run, setRun] = useState(0);
  const sent = useRef(false);
  useEffect(() => {
    if (!sent.current) return;
    sent.current = false;
    setRun((n) => n + 1);
  }, []);
  return <ApplicationForm key={run} intro={intro} onSent={() => (sent.current = true)} />;
}

/** `intro` is the page's title and opening; the thank-you screen takes its place along with the form's. */
function ApplicationForm({ intro, onSent }: { intro: ReactNode; onSent: () => void }) {
  const [values, setValues] = useState<FranchiseValues>(EMPTY_FRANCHISE);
  const [errors, setErrors] = useState<FranchiseErrors>({});
  /** Fields the applicant has left at least once: only these show an error while typing. */
  const [touched, setTouched] = useState<Partial<Record<FranchiseField, boolean>>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [pin, setPin] = useState<PinLookup>("idle");
  const [fallbackHref, setFallbackHref] = useState("");
  const honeypot = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const started = useRef(false);

  // Inline on its page: "opened" is the page itself. Each run of the form (a fresh one after every send) counts.
  useEffect(() => {
    engagement.formOpened({ form: FORM, placement: "inline" });
  }, []);
  /** City and state that came from the PIN lookup, so a later lookup may replace them but never typed text. */
  const autofilled = useRef<{ city?: string; state?: string }>({});
  /** Re-check `fields` against `next`, keeping errors only for fields already touched (or all, after a submit). */
  const recheck = (next: FranchiseValues, fields: FranchiseField[], force = false) =>
    setErrors((e) => {
      const out = { ...e };
      for (const f of fields) {
        if (!force && !touched[f] && !e[f]) continue;
        const message = franchiseFieldError(f, next);
        if (message) out[f] = message;
        else delete out[f];
      }
      return out;
    });

  const set =
    <K extends FranchiseField>(key: K) =>
    (value: FranchiseValues[K]) => {
      const next = { ...values, [key]: value };
      setValues(next);
      // The PIN rule depends on the country, so a change of country re-checks the PIN too.
      recheck(next, key === "country" ? ["country", "pinCode"] : [key]);
    };

  const blur = (key: FranchiseField) => () => {
    setTouched((t) => ({ ...t, [key]: true }));
    recheck(values, [key], true);
  };

  // A six-digit Indian PIN code fills in the city and state (the checkout's lookup), after a short pause for
  // paste and autofill. A failed lookup is silent: the applicant types them instead.
  const pinCode = values.pinCode.trim();
  const lookUp = API_URL !== "" && isIndia(values.country) && PIN_RE.test(pinCode);
  useEffect(() => {
    if (!lookUp) return;
    let alive = true;
    const timer = setTimeout(() => {
      setPin("checking");
      storeApi.checkout
        .serviceability(pinCode)
        .then((result) => {
          if (!alive) return;
          const found: { city?: string; state?: string } = {};
          setValues((v) => {
            const next = { ...v };
            if (result.city && (!v.city.trim() || v.city === autofilled.current.city)) next.city = found.city = result.city;
            if (result.state && (!v.state.trim() || v.state === autofilled.current.state)) next.state = found.state = result.state;
            return next;
          });
          autofilled.current = { ...autofilled.current, ...found };
          setErrors((e) => {
            const out = { ...e };
            if (result.city) delete out.city;
            if (result.state) delete out.state;
            return out;
          });
          setPin(result.city || result.state ? "found" : "idle");
        })
        .catch(() => alive && setPin("idle"));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [lookUp, pinCode]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const found = validateFranchise(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      track("franchise_application_failed", { reason: "fix_fields" });
      setStatus("fix");
      // Take the applicant to the first field that needs fixing.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setStatus("sending");
    const fail = () => {
      engagement.formFailed({ form: FORM, reason: "unavailable" });
      setFallbackHref(franchiseWhatsappHref(values, WHATSAPP_DIGITS));
      setStatus("failed");
    };
    if (!BOOKINGS_ENABLED) return fail();
    try {
      const res = await fetch(`${API_URL}/v1/franchise-applications`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toFranchiseInput(values, honeypot.current?.value ?? "")),
      });
      if (res.ok) {
        engagement.formSubmitted({ form: FORM, lead: true, via: "website" });
        onSent();
        return setStatus("done");
      }
      // 400: the API refused a value; anything else (off, down, 5xx): offer WhatsApp so the enquiry is not lost.
      if (res.status === 400) {
        engagement.formFailed({ form: FORM, reason: "invalid" });
        return setStatus("invalid");
      }
      fail();
    } catch {
      fail();
    }
  }

  if (status === "done") return <Thanks />;

  const l = copy.labels;
  const star = (label: string) => `${label} *`;
  const text = (key: Exclude<FranchiseField, "consent">, extra?: Partial<React.ComponentProps<typeof TextField>>) => ({
    name: key,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key)(e.target.value),
    onBlur: blur(key),
    error: errors[key],
    "aria-required": true,
    onLine: true,
    ...extra,
  });
  const sending = status === "sending";

  return (
    <>
      {intro}
      <form
        ref={form}
        noValidate
        onSubmit={onSubmit}
        onFocus={() => {
          if (started.current) return;
          started.current = true;
          engagement.formStarted({ form: FORM });
        }}
        aria-label={copy.title}
        className="relative mt-8 rounded-[1.75rem] border border-forest-900/10 bg-white/75 p-4 shadow-soft sm:p-8 lg:mt-10"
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
        <Group heading={copy.groups.you}>
          <TextField {...INPUT_ATTRS.personName} label={star(l.name)} {...text("name")} />
          {/* The latest date the picker offers (18 years ago) is set when the field is opened: today's date must not be read while the page is prerendered. */}
          <TextField
            label={star(l.dateOfBirth)}
            type="date"
            autoComplete="bday"
            onFocus={(e) => {
              e.currentTarget.max = latestBirthDate(new Date());
            }}
            {...text("dateOfBirth")}
          />
          <TextField label={star(l.education)} maxLength={100} {...text("education")} />
          <TextField label={star(l.occupation)} autoComplete="organization-title" maxLength={100} {...text("occupation")} />
          <TextField
            {...INPUT_ATTRS.inMobile}
            label={star(l.phone)}
            prefix="+91"
            maxLength={MOBILE_INPUT_MAX}
            {...text("phone", { onChange: (e) => set("phone")(typedMobile(e.target.value)) })}
          />
          <TextField {...INPUT_ATTRS.email} label={star(l.email)} {...text("email")} />
        </Group>

        <Group heading={copy.groups.address}>
          <TextField {...INPUT_ATTRS.line} label={star(l.addressLine1)} autoComplete="address-line1" maxLength={120} className="sm:col-span-2" {...text("addressLine1")} />
          <TextField
            {...INPUT_ATTRS.line}
            label={l.addressLine2}
            optional
            autoComplete="address-line2"
            maxLength={120}
            className="sm:col-span-2"
            {...text("addressLine2", { "aria-required": undefined })}
          />
          {/* India: six digits only, as on the checkout; elsewhere a postcode as typed. */}
          <TextField
            {...(isIndia(values.country) ? INPUT_ATTRS.pincode : INPUT_ATTRS.postcode)}
            label={star(l.pinCode)}
            {...text("pinCode", {
              onChange: (e) => set("pinCode")(isIndia(values.country) ? digitsOf(e.target.value).slice(0, 6) : e.target.value),
            })}
            status={
              !errors.pinCode && lookUp && pin !== "idle" ? (
                <p role="status" className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-soft">
                  {pin === "checking" && <LoaderCircle aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin" />}
                  {pin === "checking" ? copy.pin.checking : copy.pin.found}
                </p>
              ) : null
            }
          />
          <TextField {...INPUT_ATTRS.place} label={star(l.city)} autoComplete="address-level2" {...text("city")} />
          <TextField {...INPUT_ATTRS.place} label={star(l.state)} autoComplete="address-level1" {...text("state")} />
          <TextField {...INPUT_ATTRS.place} label={star(l.country)} autoComplete="country-name" {...text("country")} />
        </Group>

        <Group heading={copy.groups.business}>
          {LONG_ANSWERS.map((key) => (
            <TextArea key={key} name={key} label={l[key]} value={values[key]} onChange={set(key)} onBlur={blur(key)} error={errors[key]} />
          ))}
        </Group>

        <div className="mt-8">
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-sage-100/50 p-4">
            <input
              type="checkbox"
              name="consent"
              checked={values.consent}
              onChange={(e) => {
                setTouched((t) => ({ ...t, consent: true }));
                const next = { ...values, consent: e.target.checked };
                setValues(next);
                recheck(next, ["consent"], true);
              }}
              aria-required
              aria-invalid={!!errors.consent || undefined}
              aria-describedby={errors.consent ? "franchise-consent-error" : undefined}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-gold-700"
            />
            <span className="text-sm leading-relaxed text-forest-950">{copy.consent} *</span>
          </label>
          {errors.consent && <FieldError id="franchise-consent-error" message={errors.consent} />}
        </div>

        <div className="mt-8 border-t border-forest-900/10 pt-6">
          <button
            type="submit"
            disabled={sending}
            className={cn(
              "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-sage px-8 text-base font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint disabled:cursor-wait disabled:opacity-70 sm:w-auto",
            )}
          >
            {sending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
            {sending ? copy.sending : copy.submit}
          </button>

          <p role="status" aria-live="polite" className="mt-4 min-h-6 text-sm leading-relaxed text-forest-950">
            {status === "fix" && Object.keys(errors).length > 0 && <span className="text-destructive">{copy.status.fix}</span>}
            {status === "invalid" && <span className="text-destructive">{copy.status.invalid}</span>}
            {status === "failed" && (
              <>
                {copy.status.failed}{" "}
                <a
                  href={fallbackHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center font-semibold text-gold-700 underline underline-offset-2"
                >
                  {copy.status.whatsapp}
                </a>
              </>
            )}
          </p>
        </div>
      </form>
    </>
  );
}
