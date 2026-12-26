"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FocusEvent, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";
import { engagement } from "@store/analytics";
import type { ConsultationConfig, ConsultationInput, ConsultationLink } from "@store/storefront-kit";
import { openRazorpay, useAuth } from "@store/storefront-kit/react";
import { lineLabel, SelectField, TextField } from "@/components/store/checkout/form-field";
import { formatInr } from "@/components/store/cart/money";
import { SignInLink } from "@/components/store/account/sign-in-link";
import { MOBILE_RE } from "@/components/store/checkout/india";
import { COUNTRY_CODES, typedPhone } from "@/lib/country-phone";
import { CONCERNS, consultationCopy, ONLINE_LOCATION, VISIT_TYPES } from "@/content/consultation";
import { clinicNameFor, clinics } from "@/content/branches";
import { bookingHref, site } from "@/content/site";
import { cn } from "@/lib/cn";
import {
  configMode,
  dateBounds,
  failureOf,
  feeViewFor,
  LINK_TIMEOUT_MS,
  linkFailure,
  linkThanks,
  FIELD_ORDER,
  loadConfig,
  parsePayLink,
  payFailure,
  placementFrom,
  primaryLabel,
  toConsultationInput,
  validateConsultation,
  valuesFromLink,
  verifyFailure,
  whatsappHref,
  type ApiFailure,
  type ConsultationField,
  type ConsultationValues,
  type PaymentArea,
  type PaySession,
} from "@/lib/consultation";
import { track } from "@/lib/journey";
import { BOOKINGS_ENABLED, storeApi } from "@/lib/store";
import { BookingDone, type DonePayment } from "./booking-done";
import { FeeBox } from "./fee-box";

/*
 * The booking form on /book-consultation (client module, see CONSULTATION.md).
 *
 * Two ways to finish: "Pay online" (POST /pay, then Razorpay Checkout, then /pay/verify) and "Book now" (POST /book).
 * The booking is saved before the payment window opens, so a dismissed or failed payment offers "Try again" (the same
 * booking, never a second charge) and "Book without paying" (/pay/release). With bookings off (built without them, or
 * `config` answering 404), the form hands the details to WhatsApp instead (name, phone, clinic and date only). A
 * `config` that is slow (8 s), unreachable, rate limited or failing gives "Book now" without payment; a `book` that
 * then fails offers WhatsApp.
 *
 * book and pay allow 5 calls a minute per IP: each user action makes at most one call, and a second click while one
 * is running does nothing. Health data (concern, visit type) never reaches the URL or an analytics event.
 *
 * Link mode: `#pay=<appointmentId>.<token>` is a chat booking's payment link (website chat or WhatsApp). It is read
 * and removed from the address on the first effect, before any analytics event. The booking's details fill the form
 * (the phone read-only when WhatsApp proved it), and when online payment is on and the details are complete the
 * payment window opens at once, as if "Pay now" were pressed. Every `pay` carries the link's id and token; "Book now,
 * pay at the clinic" goes to `link/clinic` with the form instead of `book`.
 */

const copy = consultationCopy;
const FORM = "page";
/** The fee paid here, in the service_payment_* events. */
const SERVICE = "consultation";
const WHATSAPP_DIGITS = site.phone.consult.replace(/\D/g, "");
/** The site's link green (gold-700), as the shop checkout passes it to Razorpay. */
const RAZORPAY_THEME = "#3c6b22";

const EMPTY: ConsultationValues = {
  name: "",
  phone: "",
  email: "",
  visitType: "",
  concern: "",
  location: "",
  preferredDate: "",
};

/** Fields typed into: their error waits for a pause in typing. The others (lists, radios, date) check at once. */
const TYPED_FIELDS: ReadonlySet<ConsultationField> = new Set(["name", "phone", "email"]);
const TYPING_PAUSE_MS = 700;

/** What WhatsApp needs; the other fields are not sent there, so they are not asked for in that mode. */
const WHATSAPP_FIELDS: readonly ConsultationField[] = ["name", "phone", "location", "preferredDate"];

type Config = { kind: "loading" } | { kind: "whatsapp" } | ({ kind: "ready" } & ConsultationConfig);
/**
 * A chat booking's payment link: `none` without one, `closed` once it turned out expired, refunded or invalid,
 * `failed` when the API did not answer (the link is kept: "Try again", and any submission still goes to that booking).
 */
type LinkStatus = "none" | "loading" | "ready" | "failed" | "closed";
type Busy = null | "pay" | "verify" | "book" | "release";
/** A saved booking whose payment is not finished: retry and release need its id and token (memory only). */
type Session = PaySession;
/** Why the payment is unfinished. `stopped`: payment is not available any more, only "Book without paying". */
type Unfinished = "dismissed" | "failed" | "window" | "stopped";
/** `confirmed`: the server answered OK for this booking, so its messages are on their way. */
type Done = {
  payment: DonePayment;
  name: string;
  location: string;
  preferredDate: string;
  email: string;
  confirmed: boolean;
  /** A chat booking's link: the menu's thank-you texts. */
  thanks: string[];
  /** The booking "How did you hear about us?" is asked for; null when its source is known or there is no booking. */
  heardRef: ConsultationLink | null;
};

/** `config` did not answer usefully (slow, offline, 429, 5xx): booking on, payment off. */
const BOOK_ONLY: ConsultationConfig = {
  bookingEnabled: true,
  paymentEnabled: false,
  clinicFee: null,
  onlineFee: null,
};

/** This page books clinic visits only. */
const CLINICS = clinics.filter((c) => c.name !== ONLINE_LOCATION);
const COUNTRY_OPTIONS = COUNTRY_CODES.map((c) => ({ value: c.code, label: `${c.name} (+${c.code})` }));

const noop = () => () => {};
const todayMin = () => dateBounds(new Date()).min;

/**
 * From tablets up (640px) the panel's pinned footer carries the consents and the Razorpay line above the buttons; on
 * phones those scroll with the fields and only the buttons stay pinned, so the fields keep most of the screen
 * (Keva, 26 Dec 2026).
 */
const WIDE_SCREEN = "(min-width: 640px)";
const subscribeWideScreen = (onChange: () => void) => {
  const mq = window.matchMedia(WIDE_SCREEN);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};
const isWideScreen = () => window.matchMedia(WIDE_SCREEN).matches;
const todayMax = () => dateBounds(new Date()).max;

const primaryBtn =
  "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-sage px-6 text-base font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-200 hover:bg-mint disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto";
/** Beside the label of the one button that is working; the other button is merely disabled (Keva, 26 Dec 2026). */
const spinner = <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />;

const secondaryBtn =
  "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-forest-900/25 bg-white/60 px-6 text-base font-semibold text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto";

/**
 * The booking form, built afresh once the patient leaves the confirmation (the timer, "Back to home" or any link).
 * Next keeps a page's state when it is navigated away from (cacheComponents), so without this the confirmation, and
 * its finished countdown, would come back with the page.
 */
export function ConsultationForm({ panel }: { panel?: PanelHooks } = {}) {
  const [round, setRound] = useState(0);
  return <BookingForm key={round} panel={panel} onLeftDone={() => setRound((n) => n + 1)} />;
}

/** What the side panel (booking-panel.tsx) hands the form: where it was opened from, and how to talk back to it. */
export interface PanelHooks {
  /** The page area of the link that opened the panel (its `?from=`), for the "form opened" event. */
  placement: string;
  /** Close the panel: the confirmation's countdown and its Close button. */
  onClose: () => void;
  /** Razorpay's checkout is open over the page: the panel stops trapping focus so the checkout can take it. */
  onPaying: (paying: boolean) => void;
}

function BookingForm({ onLeftDone, panel }: { onLeftDone: () => void; panel?: PanelHooks }) {
  const [values, setValues] = useState<ConsultationValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [config, setConfig] = useState<Config>(BOOKINGS_ENABLED ? { kind: "loading" } : { kind: "whatsapp" });
  const [paymentOff, setPaymentOff] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [unfinished, setUnfinished] = useState<Unfinished | null>(null);
  const [notice, setNotice] = useState("");
  const [fallbackHref, setFallbackHref] = useState("");
  const [whatsappUpdates, setWhatsappUpdates] = useState(true);
  // "Authorise Keva to contact me (overrides DND)": required, ticked to start with.
  const [contactConsent, setContactConsent] = useState(true);
  /** The phone's country code without "+": India to start with; patients abroad choose theirs (Keva, 26 Dec 2026). */
  const [country, setCountry] = useState("91");
  const countryRef = useRef("91");
  const [done, setDone] = useState<Done | null>(null);
  const [link, setLink] = useState<ConsultationLink | null>(null);
  const [linkStatus, setLinkStatus] = useState<LinkStatus>("none");
  const [phoneLocked, setPhoneLocked] = useState(false);
  const [extraClinic, setExtraClinic] = useState<string | null>(null);
  /** Bumped by "Try again" to open the link once more. */
  const [linkAttempt, setLinkAttempt] = useState(0);
  /** The menu's thank-you for the link's booking, shown once it is confirmed. */
  const [thanks, setThanks] = useState<string[]>([]);
  /** The link's booking already has its source (WhatsApp asked "How did you hear about us?"). */
  const [heardKnown, setHeardKnown] = useState(false);

  const valuesRef = useRef<ConsultationValues>(EMPTY);
  const timers = useRef<Partial<Record<ConsultationField, ReturnType<typeof setTimeout>>>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const started = useRef(false);
  const opened = useRef(false);
  const requested = useRef(false);
  /** The payment is reported as a success once, whichever of verify, a retry or "already paid" learns of it first. */
  const paidReported = useRef(false);
  /** The link as read from the address: undefined until the first effect (kept, so a re-run does not lose it). */
  const linkRead = useRef<ConsultationLink | null | undefined>(undefined);
  const autoPaid = useRef(false);

  // Today in India time, read in the browser only: the page shell is prerendered at build time.
  const minDate = useSyncExternalStore(noop, todayMin, () => "");
  const wideScreen = useSyncExternalStore(subscribeWideScreen, isWideScreen, () => true);
  const maxDate = useSyncExternalStore(noop, todayMax, () => "");

  // A chat booking's payment link. Out of the address first: analytics records the address with every event.
  useEffect(() => {
    if (linkRead.current === undefined) {
      linkRead.current = parsePayLink(window.location.hash);
      if (linkRead.current) {
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }
    }
    const found = linkRead.current;
    if (!found || !BOOKINGS_ENABLED) return;
    setLink(found);
    setLinkStatus("loading");
    setNotice("");
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject({ status: 0 }), LINK_TIMEOUT_MS);
    });
    Promise.race([storeApi.consultation.link(found), timeout])
      .finally(() => clearTimeout(timer))
      .then((booking) => {
        if (!live) return;
        const d = booking.details;
        const said = linkThanks(booking);
        if (booking.payment === "paid") {
          setDone({
            payment: { kind: "paid", amount: booking.amount ?? 0 },
            name: d.name,
            location: d.location,
            preferredDate: d.preferredDate,
            email: d.email,
            confirmed: true,
            thanks: said,
            heardRef: booking.heard ? null : found,
          });
          return;
        }
        setThanks(said);
        setHeardKnown(!!booking.heard);
        if (booking.payment === "refunded") {
          setLink(null);
          setLinkStatus("closed");
          setNotice(copy.status.refunded);
          return;
        }
        const filled = valuesFromLink(
          { ...d, location: clinicNameFor(d.location) },
          CLINICS.map((c) => c.name),
        );
        const v = valuesRef.current;
        // The booking's own details win; a field it left empty keeps what the account filled in.
        valuesRef.current = Object.fromEntries(
          Object.entries(filled.values).map(([k, value]) => [k, value || v[k as ConsultationField]]),
        ) as ConsultationValues;
        setValues(valuesRef.current);
        setPhoneLocked(booking.phoneLocked && !!filled.values.phone);
        setExtraClinic(filled.extraClinic);
        setLinkStatus("ready");
      })
      .catch((err) => {
        if (!live) return;
        const kind = linkFailure(failureOf(err).status);
        if (kind === "retry") {
          setLinkStatus("failed");
          setNotice(copy.link.failed);
          return;
        }
        setLink(null);
        setLinkStatus("closed");
        setNotice(kind === "expired" ? copy.link.expired : copy.link.invalid);
      });
    return () => {
      live = false;
    };
  }, [linkAttempt]);

  // `?from=` read once, for the "form opened" event only. It is a page-area name, never health data. In the panel,
  // the opening link's `?from=`.
  const panelPlacement = panel?.placement;
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    engagement.appointmentFormOpened({
      placement: panelPlacement ?? placementFrom(window.location.search) ?? "direct",
      form: FORM,
    });
  }, [panelPlacement]);

  // Config in the browser, so the page builds with no API address. Only a 404 hands over to WhatsApp; anything else
  // that is not an answer within 8 s offers "Book now" without payment.
  useEffect(() => {
    if (!BOOKINGS_ENABLED) return;
    let live = true;
    void loadConfig(() => storeApi.consultation.config()).then((r) => {
      if (!live) return;
      const mode = configMode(r);
      if (mode === "whatsapp") setConfig({ kind: "whatsapp" });
      else
        setConfig({
          kind: "ready",
          ...(r.kind === "ok" && mode === "ready" ? r.config : BOOK_ONLY),
        });
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const t of Object.values(pending)) clearTimeout(t);
    };
  }, []);

  // Signed in: fill what is still empty from the account (name, email, verified phone), as the shop checkout does.
  // Never overwrites what the patient typed.
  const { ready: authReady, signedIn, session: account, accessToken } = useAuth();
  const prefilledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!account || prefilledFor.current === account.user.id) return;
    prefilledFor.current = account.user.id;
    const u = account.user;
    const name = String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? "");
    const phone = (u.phone ?? "").replace(/^\+?91/, "");
    const v = valuesRef.current;
    valuesRef.current = {
      ...v,
      name: v.name || name,
      email: v.email || (u.email ?? ""),
      phone: v.phone || (MOBILE_RE.test(phone) ? phone : ""),
    };
    setValues(valuesRef.current);
  }, [account]);

  // The payment window closed without paying: its trigger was disabled meanwhile, so put focus on "Try again".
  useEffect(() => {
    if (unfinished) actionsRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [unfinished]);

  const whatsappMode = config.kind === "whatsapp";
  const linkLoading = linkStatus === "loading";
  const fees =
    config.kind === "ready" && config.paymentEnabled && config.clinicFee !== null && config.onlineFee !== null
      ? { clinicFee: config.clinicFee, onlineFee: config.onlineFee }
      : null;
  const payAvailable = !!fees && !paymentOff;
  const area: PaymentArea = {
    loading: config.kind === "loading",
    fees,
    paymentOff,
    session,
    stopped: unfinished === "stopped",
    busy,
  };
  const feeView = whatsappMode ? null : feeViewFor(area);

  // Link mode: the patient pressed "Pay now" in the chat, so the payment window opens as soon as the filled details
  // are complete and payment is on. Once per page load; closing it leaves the usual "Try again" panel.
  useEffect(() => {
    if (autoPaid.current || linkStatus !== "ready" || !payAvailable || session) return;
    if (Object.keys(validateConsultation(valuesRef.current, undefined, countryRef.current)).length) return;
    autoPaid.current = true;
    void pay();
    // `pay` reads this render's values; re-running it on every change would reopen the window.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkStatus, payAvailable, session]);
  const primary = primaryLabel(area);
  const feePanel = feeView !== null;

  /** One field's error as it stands now, shown or cleared without touching the other fields. */
  function validateField(field: ConsultationField) {
    const message = validateConsultation(valuesRef.current, undefined, countryRef.current)[field];
    setErrors((e) => {
      if (e[field] === message) return e;
      const rest = { ...e };
      if (message) rest[field] = message;
      else delete rest[field];
      return rest;
    });
  }

  // The error goes away as soon as the patient edits the field, and is checked again once they pause (or pick an
  // option, or leave the field), so a mistake shows before submit but never mid-word.
  const set = (field: ConsultationField) => (value: string) => {
    valuesRef.current = { ...valuesRef.current, [field]: value };
    setValues(valuesRef.current);
    if (errors[field]) {
      setErrors((e) => {
        const rest = { ...e };
        delete rest[field];
        return rest;
      });
    }
    clearTimeout(timers.current[field]);
    timers.current[field] = setTimeout(() => validateField(field), TYPED_FIELDS.has(field) ? TYPING_PAUSE_MS : 0);
  };

  /** Leaving a field the patient has edited checks it at once, without waiting for the pause. */
  function onBlur(e: FocusEvent<HTMLFormElement>) {
    const field = (e.target as { name?: string }).name as ConsultationField | undefined;
    if (!field || timers.current[field] === undefined) return;
    clearTimeout(timers.current[field]);
    validateField(field);
  }

  function focusField(field: string) {
    const el = formRef.current?.elements.namedItem(field);
    const target = el instanceof RadioNodeList ? (el[0] as HTMLElement | undefined) : (el as HTMLElement | null);
    target?.focus();
  }

  function showErrors(found: Record<string, string>) {
    for (const t of Object.values(timers.current)) clearTimeout(t);
    setErrors(found);
    setNotice(copy.errors.summary);
    setFallbackHref("");
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) focusField(first);
  }

  /** Validated input, or null after showing the errors and moving focus to the first one. */
  function check(fields?: readonly ConsultationField[]): (ConsultationInput & { website: string }) | null {
    const all = validateConsultation(values, undefined, country);
    const found: Record<string, string> = fields
      ? Object.fromEntries(Object.entries(all).filter(([k]) => fields.includes(k as ConsultationField)))
      : { ...all };
    if (!contactConsent) found.contactConsent = copy.contactConsent.required;
    if (Object.keys(found).length) {
      showErrors(found);
      // the tick box is not one of the fields showErrors walks: focus it when it is the only thing to fix
      if (Object.keys(found).length === 1 && found.contactConsent) focusField("contactConsent");
      return null;
    }
    setErrors({});
    return toConsultationInput(values, honeypot.current?.value ?? "", whatsappUpdates, contactConsent, country);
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

  /** `ref`: the booking just made or paid for, so the done screen can ask "How did you hear about us?". */
  function complete(payment: DonePayment, confirmed: boolean, ref: ConsultationLink | null = session ?? link) {
    if (!requested.current) {
      requested.current = true;
      engagement.appointmentRequested({
        via: "website",
        form: FORM,
        location: values.location,
      });
    }
    setSession(null);
    setUnfinished(null);
    setDone({
      payment,
      name: values.name,
      location: values.location,
      preferredDate: values.preferredDate,
      email: values.email,
      confirmed,
      // Only for the link's own booking: a link that closed books afresh, with no menu behind it.
      thanks: link ? thanks : [],
      heardRef: ref && !(link && ref.appointmentId === link.appointmentId && heardKnown) ? ref : null,
    });
  }

  /** A 400 from the API: show its fields with this form's own messages. */
  function showApiFields(fields: unknown): boolean {
    const list = Array.isArray(fields) ? fields.filter((f): f is ConsultationField => FIELD_ORDER.includes(f)) : [];
    if (!list.length) return false;
    showFields(list);
    return true;
  }

  function showFields(list: readonly ConsultationField[]) {
    showErrors(Object.fromEntries(list.map((f) => [f, copy.errors[f]])));
  }

  function offerWhatsapp(message: string) {
    setNotice(message);
    setFallbackHref(whatsappHref(values, WHATSAPP_DIGITS, country));
  }

  /** `service_payment_succeeded`, once per page: verify, a retry or "already paid" may each be the first to know. */
  function reportPaid(amount: number, verified: boolean) {
    if (paidReported.current) return;
    paidReported.current = true;
    engagement.servicePaymentSucceeded({
      service: SERVICE,
      form: FORM,
      value: amount,
      verified,
    });
  }

  async function pay() {
    const input = check();
    if (!input || !begin("pay")) return;
    setUnfinished(null);
    try {
      await payOnce(input);
    } finally {
      end();
    }
  }

  async function payOnce(input: ConsultationInput & { website: string }) {
    let result;
    try {
      result = await storeApi.consultation.pay(input, session ?? link ?? undefined, accessToken ?? undefined);
    } catch (err) {
      payFailed(failureOf(err));
      return;
    }
    if (result.status === "paid") {
      // An earlier attempt's payment (a UPI approval after the window closed, say) was confirmed just now.
      reportPaid(session?.amount ?? fees?.onlineFee ?? 0, true);
      return complete({ kind: "paid", amount: session?.amount ?? fees?.onlineFee ?? 0 }, true);
    }
    if (result.status !== "pay") return complete({ kind: "later" }, true, null); // filled honeypot: a silent success

    // The amount shown from here on is this order's own amount, not the fee from config.
    const current: Session = {
      appointmentId: result.appointmentId,
      token: result.token,
      amount: result.amount,
    };
    setSession(current);
    engagement.servicePaymentStarted({
      service: SERVICE,
      form: FORM,
      value: current.amount,
    });
    let declined = false;
    let outcome: Awaited<ReturnType<typeof openRazorpay>>;
    panel?.onPaying(true);
    try {
      outcome = await openRazorpay({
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
    } catch {
      // Checkout threw while opening (a bad key, a broken script): the same as the script not loading.
      outcome = { status: "unavailable" };
    } finally {
      panel?.onPaying(false);
    }

    if (outcome.status === "paid") {
      setBusy("verify");
      try {
        await storeApi.consultation.verify(outcome.payment);
        reportPaid(current.amount, true);
        complete({ kind: "paid", amount: current.amount }, true, current);
      } catch (err) {
        // "received, confirming" (the webhook confirms it) or "check" (left for staff): see verifyFailure.
        const kind = verifyFailure(failureOf(err));
        if (kind === "check") {
          engagement.servicePaymentFailed({
            service: SERVICE,
            form: FORM,
            reason: "verify_failed",
            value: current.amount,
          });
        } else {
          reportPaid(current.amount, false);
        }
        complete({ kind }, false, current);
      }
      return;
    }
    engagement.servicePaymentFailed({
      service: SERVICE,
      form: FORM,
      reason: outcome.status === "unavailable" ? "unavailable" : declined ? "declined" : "dismissed",
      value: current.amount,
    });
    setUnfinished(outcome.status === "unavailable" ? "window" : declined ? "failed" : "dismissed");
  }

  function payFailed(failure: ApiFailure) {
    const what = payFailure(failure, !!session);
    switch (what.kind) {
      case "rate_limited":
        return setNotice(copy.status.rateLimited);
      case "fields":
        engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
        return showFields(what.fields);
      case "offline_retry":
        engagement.servicePaymentFailed({
          service: SERVICE,
          form: FORM,
          reason: "create_failed",
        });
        return setNotice(copy.status.offline);
      case "offline_whatsapp":
        engagement.servicePaymentFailed({
          service: SERVICE,
          form: FORM,
          reason: "create_failed",
        });
        engagement.appointmentRequestFailed({
          reason: "unavailable",
          form: FORM,
        });
        return offerWhatsapp(copy.status.offline);
      case "refunded":
        // The booking is closed; the details unlock so the patient can book again.
        setSession(null);
        setUnfinished(null);
        return setNotice(copy.status.refunded);
      case "stopped":
        // The booking exists (payment switched off, gateway down, an earlier payment to check): finish without paying.
        engagement.servicePaymentSkipped({
          service: SERVICE,
          form: FORM,
          reason: "payment_unavailable",
        });
        return setUnfinished("stopped");
      case "payment_off":
        engagement.servicePaymentSkipped({
          service: SERVICE,
          form: FORM,
          reason: "payment_off",
        });
        setPaymentOff(true);
        return setNotice(copy.status.paymentOff);
    }
  }

  async function book() {
    const input = check();
    if (!input || !begin("book")) return;
    try {
      // A chat booking already exists: choosing the clinic updates it instead of booking again.
      let ref: ConsultationLink | null = link;
      if (link) await storeApi.consultation.linkClinic({ ...link, details: input }, accessToken ?? undefined);
      else {
        const saved = await storeApi.consultation.book(input, accessToken ?? undefined);
        ref = saved.appointmentId && saved.token ? { appointmentId: saved.appointmentId, token: saved.token } : null;
      }
      track("consultation_booked_without_payment", {
        had_payment_attempt: false,
      });
      complete({ kind: "later" }, true, ref);
    } catch (err) {
      const { status, body } = failureOf(err);
      if (status === 429) return setNotice(copy.status.rateLimited);
      if (status === 400 && showApiFields(body?.fields)) {
        engagement.appointmentRequestFailed({ reason: "invalid", form: FORM });
        return;
      }
      // Bookings switched off (404), the server down or offline: hand over to WhatsApp with one tap.
      engagement.appointmentRequestFailed({
        reason: "unavailable",
        form: FORM,
      });
      offerWhatsapp(copy.status.unavailable);
    } finally {
      end();
    }
  }

  async function release() {
    if (!session || !begin("release")) return;
    // The choice is made whatever the API answers: the booking is saved either way.
    engagement.servicePaymentSkipped({
      service: SERVICE,
      form: FORM,
      reason: "pay_later",
    });
    try {
      await storeApi.consultation.release({
        appointmentId: session.appointmentId,
        token: session.token,
      });
      track("consultation_booked_without_payment", {
        had_payment_attempt: true,
      });
      complete({ kind: "later" }, true);
    } catch (err) {
      const { status } = failureOf(err);
      if (status === 429) return setNotice(copy.status.rateLimited);
      if (status === undefined) return setNotice(copy.status.offline);
      // The booking was saved before payment; the front desk has it whatever this answer says.
      complete({ kind: "later" }, false);
    } finally {
      end();
    }
  }

  function sendWhatsapp() {
    if (!check(WHATSAPP_FIELDS)) return;
    const href = whatsappHref(values, WHATSAPP_DIGITS, country);
    // Opened in the click handler itself, so the browser does not block the new tab. The link stays below too.
    window.open(href, "_blank", "noopener,noreferrer");
    if (!requested.current) {
      requested.current = true;
      engagement.appointmentRequested({
        via: "whatsapp",
        form: FORM,
        location: values.location,
      });
    }
    setNotice(copy.status.whatsappOpening);
    setFallbackHref(href);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyRef.current) return;
    if (whatsappMode) return sendWhatsapp();
    if (config.kind === "loading" || linkLoading) return;
    if (session) return unfinished === "stopped" ? void release() : void pay();
    return payAvailable ? void pay() : void book();
  }

  function onStart() {
    if (started.current) return;
    started.current = true;
    engagement.appointmentFormStarted({ form: FORM });
  }

  if (done) return <BookingDone {...done} onLeave={onLeftDone} onFinish={panel?.onClose} />;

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
  const statusText = notice || unfinishedMessage || (linkLoading ? copy.link.loading : "");
  const sending = busy === "book" || busy === "release";
  /**
   * Every required field filled in and valid, and the consent box ticked: the booking buttons stay off until then
   * (Keva, 26 Dec 2026). The WhatsApp route asks for fewer fields and has no tick box.
   *
   * The check reads today's date, which a prerendered page may not do (the build fails), so it waits for `minDate`:
   * empty while prerendering and hydrating, when the form is blank and the buttons are off anyway.
   */
  const missing = minDate ? validateConsultation(values, undefined, country) : null;
  const ready =
    missing !== null &&
    (whatsappMode ? WHATSAPP_FIELDS.every((field) => !missing[field]) : Object.keys(missing).length === 0 && contactConsent);
  const f = copy.fields;
  const locked = !!session;
  /** Spans both columns, on the same switch as the fieldset's columns. */
  const wide = panel ? "@xl:col-span-2" : "sm:col-span-2";

  /** The Razorpay line: under the buttons on the page; in the panel, above them. */
  const secureNote = payAvailable && (
    <p className={cn("flex items-start gap-1.5 text-xs leading-relaxed text-ink-soft", panel ? "mb-3" : "mt-3")}>
      <ShieldCheck aria-hidden strokeWidth={1.75} className="mt-px size-3.5 shrink-0" />
      {copy.fee.secure}
    </p>
  );

  /**
   * The two tick boxes, small and close together: in the fieldset on the page; in the panel, in the footer above the
   * buttons from tablets up, and after the fields on phones (Keva, 26 Dec 2026).
   */
  const footerConsents = !!panel && wideScreen;
  const consentLabel = "flex cursor-pointer items-start gap-2.5 text-xs leading-snug";
  const consentBox = "mt-px size-4 shrink-0 cursor-pointer accent-gold-700";
  const consents = whatsappMode ? null : (
    <div className={panel ? cn("space-y-1.5 pb-3", !footerConsents && "mt-2") : cn("mt-2 space-y-1.5", wide)}>
      <div>
        <label className={consentLabel}>
          <input
            type="checkbox"
            name="contactConsent"
            aria-required
            aria-invalid={!!errors.contactConsent || undefined}
            aria-describedby={errors.contactConsent ? "contactConsent-error" : undefined}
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
            className={consentBox}
          />
          <span className="text-forest-950">{copy.contactConsent.label}</span>
        </label>
        {errors.contactConsent && (
          <p
            id="contactConsent-error"
            className="mt-1 pl-[1.625rem] text-xs text-destructive"
          >
            {errors.contactConsent}
          </p>
        )}
      </div>
      <label className={consentLabel}>
        <input
          type="checkbox"
          name="whatsappUpdates"
          checked={whatsappUpdates}
          onChange={(e) => setWhatsappUpdates(e.target.checked)}
          className={consentBox}
        />
        <span className="text-forest-950">{copy.whatsappUpdates.label}</span>
      </label>
    </div>
  );

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={onSubmit}
      onFocus={onStart}
      onBlur={onBlur}
      aria-labelledby="consultation-form-title"
      aria-busy={busy !== null || undefined}
      className={cn(
        "relative",
        // In the panel the form fills the scroll area, so its footer can sit at the very bottom (mt-auto below).
        panel && "flex flex-1 flex-col",
        !panel && "rounded-2xl border border-forest-900/10 bg-white/75 p-4 shadow-soft sm:p-8",
      )}
    >
      {/* In the panel its own title says it all: this one stays for screen readers. */}
      <h2
        id="consultation-form-title"
        className={panel ? "sr-only" : "font-display text-2xl font-semibold text-forest-900"}
      >
        {copy.formTitle}
      </h2>
      {authReady && !signedIn && (
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {copy.signIn.before}{" "}
          <SignInLink next={bookingHref} className="font-medium text-gold-700 underline-offset-4 hover:underline">
            {copy.signIn.link}
          </SignInLink>{" "}
          {copy.signIn.after}
        </p>
      )}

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

      {/* Two columns from small screens up; in the panel, from when the panel itself is wide enough (container query). */}
      <fieldset
        disabled={locked || linkLoading}
        className={cn(
          "mt-6 grid min-w-0 gap-x-4 gap-y-0",
          panel ? "mb-6 @xl:grid-cols-2 @xl:gap-y-1" : "sm:grid-cols-2 sm:gap-y-1",
        )}
      >
        <legend className="sr-only">{copy.formTitle}</legend>
        {locked && <p className={cn("text-sm text-ink-soft", wide)}>{copy.status.detailsLocked}</p>}
        <TextField
          plain
          label={`${f.name.label} *`}
          name="name"
          aria-required
          autoComplete="name"
          maxLength={80}
          placeholder={f.name.placeholder}
          value={values.name}
          onChange={(e) => set("name")(e.target.value)}
          error={errors.name}
          className={wide}
        />
        {/* The country code is a list ("+91" to start with); the box keeps the number without it. A number that
            WhatsApp proved (a chat booking's link) is locked, code and all. */}
        <TextField
          plain
          label={`${f.phone.label} *`}
          prefix={`+${country}`}
          prefixChoice={{
            label: f.phone.country,
            value: country,
            options: COUNTRY_OPTIONS,
            disabled: phoneLocked,
            onChange: (code) => {
              countryRef.current = code;
              setCountry(code);
              set("phone")(typedPhone(valuesRef.current.phone, code));
            },
          }}
          name="phone"
          aria-required
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder={country === "91" ? f.phone.placeholder : undefined}
          value={values.phone}
          onChange={(e) => set("phone")(typedPhone(e.target.value, country))}
          error={errors.phone}
          readOnly={phoneLocked}
          hint={phoneLocked ? copy.link.phoneLocked : undefined}
        />
        {!whatsappMode && (
          <TextField
            plain
            label={f.email.label}
            placeholder={f.email.placeholder}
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
        )}

        {!whatsappMode && (
          <VisitType plain value={values.visitType} onChange={set("visitType")} error={errors.visitType} />
        )}

        {!whatsappMode && (
          <SelectField
            plain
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
              <option key={c} value={c} className="text-forest-950">
                {c}
              </option>
            ))}
          </SelectField>
        )}

        <SelectField
          plain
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
            <option key={c.name} value={c.name} className="text-forest-950">
              {c.name}
            </option>
          ))}
          {/* A centre from the chat that this list does not have stays selectable. */}
          {extraClinic && (
            <option value={extraClinic} className="text-forest-950">
              {extraClinic}
            </option>
          )}
        </SelectField>
        <TextField
          plain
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

        {!footerConsents && consents}
        {panel && !footerConsents && secureNote}
      </fieldset>

      {/* In the panel the fee and the buttons stay at the bottom while the fields scroll (sticky footer). */}
      <div
        className={
          panel
            ? "sticky bottom-0 z-10 -mx-4 mt-auto border-t border-forest-900/10 bg-ivory px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8 sm:pt-5 sm:pb-5"
            : "mt-8 border-t border-forest-900/10 pt-6"
        }
      >
        {/* Disabled with the rest of the form once an order is waiting for payment. */}
        {footerConsents && consents && (
          <fieldset disabled={locked || linkLoading} className="min-w-0">
            <legend className="sr-only">{copy.formTitle}</legend>
            {consents}
          </fieldset>
        )}
        {/* In the panel the Razorpay note sits above the buttons, under the consents. */}
        {footerConsents && secureNote}
        {whatsappMode && (
          <p className="rounded-2xl border border-forest-900/10 bg-sage-100/50 px-5 py-4 text-sm leading-relaxed text-forest-950">
            {copy.status.whatsappMode}
          </p>
        )}

        {/* Fees known and nothing paid yet: two buttons, the first carrying the fee and what it replaces. */}
        {feeView?.kind === "fees" ? (
          <PayChoice
            clinicFee={feeView.clinicFee}
            onlineFee={feeView.onlineFee}
            payBusyLabel={busy === "pay" || busy === "verify" ? primary : null}
            bookLabel={sending ? copy.actions.sending : copy.actions.bookNow}
            bookBusy={sending}
            disabled={busy !== null || linkLoading || !ready}
            onBook={() => void book()}
            fill={!!panel}
          />
        ) : (
          <>
            {/* Loading, or an order waiting to be paid: the fee box and its buttons as one panel. */}
            <div
              className={cn(
                feePanel &&
                  "rounded-2xl border border-forest-900/10 bg-sage-100/50 p-5 sm:p-6 lg:flex lg:items-center lg:justify-between lg:gap-8",
              )}
            >
              {feePanel && (
                <FeeBox view={feeView} className="min-h-[5.25rem] border-0 bg-transparent p-0 sm:min-h-[4.25rem]" />
              )}

              <div
                ref={actionsRef}
                className={cn(
                  "mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap",
                  feePanel && "lg:mt-0 lg:shrink-0 lg:justify-end",
                  panel && !feePanel && "mt-0 sm:flex-nowrap sm:[&>button]:flex-1",
                )}
              >
                {whatsappMode ? (
                  <button type="submit" disabled={!ready} className={primaryBtn}>
                    {copy.actions.whatsapp}
                  </button>
                ) : session ? (
                  <>
                    <button type="submit" disabled={busy !== null} className={primaryBtn}>
                      {(busy === "pay" || busy === "verify" || (busy === "release" && unfinished === "stopped")) && spinner}
                      {primary}
                    </button>
                    {unfinished !== "stopped" && (
                      <button
                        type="button"
                        onClick={() => void release()}
                        disabled={busy !== null}
                        className={secondaryBtn}
                      >
                        {sending && spinner}
                        {sending ? copy.actions.sending : copy.actions.bookWithoutPaying}
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="submit"
                    disabled={busy !== null || config.kind === "loading" || !ready}
                    className={primaryBtn}
                  >
                    {busy !== null && spinner}
                    {primary}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {!panel && secureNote}

        <p
          role="status"
          aria-live="polite"
          className={cn("text-sm leading-relaxed text-forest-950", panel ? "mt-2" : "mt-4 min-h-6")}
        >
          {statusText}
          {linkStatus === "failed" && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => setLinkAttempt((n) => n + 1)}
                className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-gold-700 underline underline-offset-2"
              >
                {copy.link.retry}
              </button>
            </>
          )}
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

/**
 * The two ways to book, as two buttons. "Pay now" shows the online fee with the clinic fee struck through beside it
 * (amounts are paise from the API) and submits the form; "Book now" books without paying.
 */
function PayChoice({
  clinicFee,
  onlineFee,
  payBusyLabel,
  bookLabel,
  bookBusy,
  disabled,
  onBook,
  fill,
}: {
  /** The buttons share the row's full width (the side panel's footer). */
  fill?: boolean;
  clinicFee: number;
  onlineFee: number;
  /** "Opening payment…" and the like while a payment is under way; null shows the fee. */
  payBusyLabel: string | null;
  bookLabel: string;
  /** "Book now" is the one working (its label says "Sending…"). */
  bookBusy: boolean;
  disabled: boolean;
  onBook: () => void;
}) {
  const c = copy.fee;
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:flex-wrap", fill && "sm:flex-nowrap sm:[&>button]:flex-1")}>
      <button type="submit" disabled={disabled} className={primaryBtn}>
        {payBusyLabel && spinner}
        {payBusyLabel ?? (
          <>
            <span>
              {c.payNow} {formatInr(onlineFee)}
            </span>
            {clinicFee > onlineFee && (
              <span className="font-normal text-forest-950/70">
                <span className="sr-only">{c.insteadOf} </span>
                <s>{formatInr(clinicFee)}</s>
              </span>
            )}
          </>
        )}
      </button>
      <button type="button" onClick={onBook} disabled={disabled} className={secondaryBtn}>
        {bookBusy && spinner}
        {bookLabel}
      </button>
    </div>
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

/** New consultation or follow-up: two small native radios on one row, in a radiogroup that carries the error. Also used by the booking popup. */
export function VisitType({
  value,
  onChange,
  error,
  plain,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  /** The plain look: the two choices in a box with its title on the border line, and a one-line error (see the shared form fields). */
  plain?: boolean;
}) {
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
      className={cn("min-w-0", plain && "relative pt-2.5")}
    >
      {/* In the plain look the title sits on the box's top border line, as on the fields beside it. */}
      <p id={labelId} className={plain ? cn(lineLabel, "top-2.5") : "mb-1.5 block text-sm font-medium text-forest-950"}>
        {plain ? copy.fields.visitType.label : copy.fields.visitType.question} *
      </p>
      {plain ? (
        // A box the size of the fields beside it, holding the two choices in a row. Only the radio mark shows what
        // is chosen (Keva, 26 Dec 2026): a green ring with a dot. Still two native radios underneath.
        <div
          className={cn(
            "flex h-12 items-center gap-x-5 rounded-md border px-4 transition-colors",
            error ? "border-destructive" : "border-forest-900/12",
          )}
        >
          {VISIT_TYPES.map((t) => (
            <label
              key={t.value}
              className="group/opt flex h-full min-w-0 cursor-pointer items-center gap-2 text-sm font-medium text-forest-900 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
            >
              <input
                type="radio"
                name="visitType"
                value={t.value}
                checked={value === t.value}
                onChange={() => onChange(t.value)}
                aria-describedby={error ? errorId : undefined}
                className="sr-only"
              />
              {/* The radio mark: a ring, green with a dot once chosen. */}
              <span
                aria-hidden
                className="grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-forest-900/45 transition-colors group-hover/opt:border-forest-900/70 group-has-[:checked]/opt:border-gold-700 group-has-[:focus-visible]/opt:outline-2 group-has-[:focus-visible]/opt:outline-offset-2 group-has-[:focus-visible]/opt:outline-gold-500"
              >
                <span className="size-2 rounded-full bg-gold-700 opacity-0 group-has-[:checked]/opt:opacity-100" />
              </span>
              <span className="truncate">{t.label}</span>
            </label>
          ))}
        </div>
      ) : (
        <div className="flex min-h-12 flex-wrap items-center gap-x-6">
          {VISIT_TYPES.map((t) => (
            <label
              key={t.value}
              className="flex min-h-11 cursor-pointer items-center gap-2 text-base text-forest-950 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
            >
              <input
                type="radio"
                name="visitType"
                value={t.value}
                checked={value === t.value}
                onChange={() => onChange(t.value)}
                aria-describedby={error ? errorId : undefined}
                className="size-4 shrink-0 cursor-pointer accent-[#3c6b22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
              />
              {t.label}
            </label>
          ))}
        </div>
      )}
      {plain ? (
        <p id={error ? errorId : undefined} className="mt-0.5 h-4 truncate text-xs leading-4 text-destructive sm:mt-1">
          {error}
        </p>
      ) : (
        error && <FieldError id={errorId} message={error} />
      )}
    </div>
  );
}
