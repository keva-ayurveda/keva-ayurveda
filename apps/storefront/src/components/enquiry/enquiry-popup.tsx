"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { engagement } from "@store/analytics";
import { useAuth } from "@store/storefront-kit/react";
import { useChat } from "@/components/chat/chat-provider";
import { SelectField, TextField } from "@/components/store/checkout/form-field";
import { typedMobile } from "@/components/store/checkout/india";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { enquiryCopy as copy } from "@/content/enquiry";
import { clinics } from "@/content/branches";
import { site } from "@/content/site";
import {
  EMPTY_ENQUIRY,
  ENQUIRY_OPEN_EVENT,
  ENQUIRY_RETRY_MS,
  ENQUIRY_SEEN_KEY,
  ENQUIRY_START_KEY,
  enquiryWhatsappHref,
  quietPath,
  remainingDelay,
  toEnquiryInput,
  validateEnquiry,
  type EnquiryValues,
} from "@/lib/enquiry-popup";
import { BOOKINGS_ENABLED, storeApi } from "@/lib/store";

const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
const FORM = "enquiry_popup";
/** How long the thank-you stays before the popup closes itself. */
const DONE_CLOSE_MS = 2500;

type Status = "idle" | "sending" | "done" | "invalid" | "failed";

/** The visitor is in the middle of something the popup must not interrupt: typing, or another dialog or sheet. */
function busy(): boolean {
  if (document.hidden) return true;
  if (document.activeElement?.matches("input, textarea, select, [contenteditable='true']")) return true;
  return !!document.querySelector("[data-slot='dialog-content'], [data-slot='sheet-content']");
}

/**
 * The timed enquiry popup. It opens by itself once per browser session, ENQUIRY_DELAY_MS after the visitor's
 * first page, for visitors who are not signed in. It waits its turn (lib/enquiry-popup.ts) when the visitor is
 * typing, has the chat open, or is on a booking, payment, cart or account page. The enquiry is saved through
 * POST /v1/appointments with kind "enquiry", so the admin lists it under Enquiries. A page button can also
 * open it at once (openEnquiry in lib/enquiry-popup.ts, used by EnquiryButton), with the message filled in.
 */
export function EnquiryPopup() {
  const { signedIn, ready } = useAuth();
  const { isOpen: chatOpen } = useChat();
  const [open, setOpen] = useState(false);
  /** What a button's enquiry is about; empty for the timed popup. */
  const [about, setAbout] = useState("");

  // A button asked for the popup: open it now, and count it as this session's popup so the timer stays quiet.
  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    const onAsk = (e: Event) => {
      setAbout((e as CustomEvent<string>).detail ?? "");
      setOpen(true);
      try {
        window.sessionStorage.setItem(ENQUIRY_SEEN_KEY, "1");
      } catch {
        // storage blocked: nothing to remember
      }
      engagement.appointmentFormOpened({ placement: "page_button", form: FORM });
    };
    window.addEventListener(ENQUIRY_OPEN_EVENT, onAsk);
    return () => window.removeEventListener(ENQUIRY_OPEN_EVENT, onAsk);
  }, []);

  // What the timer reads when it fires, kept current without restarting the wait. The page is read from
  // window.location at that moment, not with usePathname(): that hook in the root layout stops Next from
  // prerendering pages with a dynamic address (the build fails on them).
  const live = useRef({ signedIn, ready, chatOpen });
  useEffect(() => {
    live.current = { signedIn, ready, chatOpen };
  }, [signedIn, ready, chatOpen]);

  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    let store: Storage;
    try {
      store = window.sessionStorage;
      if (store.getItem(ENQUIRY_SEEN_KEY)) return;
    } catch {
      return; // storage blocked: without it "once per session" can't be kept, so stay quiet
    }
    let start = Number(store.getItem(ENQUIRY_START_KEY));
    if (!start) {
      start = Date.now();
      store.setItem(ENQUIRY_START_KEY, String(start));
    }
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      const now = live.current;
      if (store.getItem(ENQUIRY_SEEN_KEY)) return;
      if (now.ready && now.signedIn) {
        store.setItem(ENQUIRY_SEEN_KEY, "1"); // a signed-in customer is not a new visitor
        return;
      }
      if (!now.ready || quietPath(window.location.pathname) || now.chatOpen || busy()) {
        timer = setTimeout(attempt, ENQUIRY_RETRY_MS);
        return;
      }
      store.setItem(ENQUIRY_SEEN_KEY, "1");
      setAbout("");
      setOpen(true);
      engagement.appointmentFormOpened({ placement: "auto_popup", form: FORM });
    };
    timer = setTimeout(attempt, remainingDelay(start, Date.now()));
    return () => clearTimeout(timer);
  }, []);

  if (!BOOKINGS_ENABLED) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {open && <EnquiryDialog message={about} onDone={() => setOpen(false)} />}
    </Dialog>
  );
}

function EnquiryDialog({ message, onDone }: { message: string; onDone: () => void }) {
  const [values, setValues] = useState<EnquiryValues>({ ...EMPTY_ENQUIRY, message });
  const [errors, setErrors] = useState<ReturnType<typeof validateEnquiry>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [fallbackHref, setFallbackHref] = useState("");
  const honeypot = useRef<HTMLInputElement>(null);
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
    if (Object.keys(found).length > 0) return;
    setStatus("sending");
    try {
      await storeApi.appointments.create(toEnquiryInput(values, honeypot.current?.value ?? ""));
      engagement.appointmentRequested({ via: "website", form: FORM, location: values.clinic || undefined });
      setStatus("done");
    } catch (err) {
      if ((err as { status?: number }).status === 400) {
        engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
        setStatus("invalid");
        return;
      }
      // Bookings switched off, rate limited or offline: hand the details to WhatsApp so the enquiry isn't lost.
      engagement.appointmentRequestFailed({ reason: "unavailable", form: FORM });
      setFallbackHref(enquiryWhatsappHref(values, WHATSAPP_DIGITS));
      setStatus("failed");
    }
  }

  const f = copy.fields;
  return (
    <DialogContent
      // Focus the heading, not the first field: an unasked-for popup must not throw the phone keyboard up.
      initialFocus={title}
      className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-3xl bg-ivory p-6 text-forest-950 sm:max-w-2xl sm:p-8"
    >
      {status === "done" ? (
        <div role="status" className="flex flex-col items-center py-6 text-center">
          <CircleCheck aria-hidden className="size-14 text-forest-700" />
          <DialogTitle ref={title} tabIndex={-1} className="mt-4 font-display text-2xl font-semibold outline-none">
            {copy.done.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">{copy.done.text}</DialogDescription>
        </div>
      ) : (
        <>
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="pr-10 font-display text-2xl leading-tight font-semibold outline-none"
          >
            {copy.title}
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink-soft">{copy.intro}</DialogDescription>

          <form
            noValidate
            onSubmit={onSubmit}
            onFocus={() => {
              if (started.current) return;
              started.current = true;
              engagement.appointmentFormStarted({ form: FORM });
            }}
            className="mt-5 grid gap-4 sm:grid-cols-2 sm:gap-x-5"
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
              prefix="+91"
              name="phone"
              aria-required
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={values.phone}
              onChange={(e) => set("phone")(typedMobile(e.target.value))}
              error={errors.phone}
            />
            <SelectField
              label={f.clinic.label}
              required={false}
              name="clinic"
              value={values.clinic}
              onChange={(e) => set("clinic")(e.target.value)}
            >
              <option value="">{f.clinic.empty}</option>
              {clinics.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <TextField
              label={f.message.label}
              required={false}
              name="message"
              maxLength={500}
              placeholder={f.message.placeholder}
              value={values.message}
              onChange={(e) => set("message")(e.target.value)}
            />

            <div className="sm:col-span-2">
              <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug text-ink-soft">
                <input
                  type="checkbox"
                  name="consent"
                  aria-required
                  aria-invalid={!!errors.consent || undefined}
                  checked={values.consent}
                  onChange={(e) => set("consent")(e.target.checked)}
                  className="mt-0.5 size-5 shrink-0 cursor-pointer accent-gold-700"
                />
                <span>{copy.consent} *</span>
              </label>
              {errors.consent && (
                <p className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive">
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {errors.consent}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={status === "sending"}
              className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-sage px-6 text-base sm:col-span-2 font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint focus-visible:ring-3 focus-visible:ring-gold-500/40 focus-visible:outline-none disabled:cursor-wait disabled:opacity-70"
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
        </>
      )}
    </DialogContent>
  );
}
