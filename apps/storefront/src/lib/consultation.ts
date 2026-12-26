import { checkEmail, PERSON_NAME_MAX, PERSON_NAME_RE } from "@store/core";
import type { ConsultationConfig, ConsultationInput, ConsultationLink, LinkDetails } from "@store/storefront-kit";
import { validPhone } from "./country-phone";
import { formatInr } from "../components/store/cart/money";
import { CONCERNS, consultationCopy } from "../content/consultation";

/*
 * Book your consultation page: pure rules (client module, see CONSULTATION.md). The field rules are the shared
 * ones in @store/core, which the API's parser (apps/api/src/lib/consultation.ts) uses too, so the visitor sees a
 * mistake before sending; the API still decides.
 * Unit-tested in consultation.test.ts. No health data leaves through anything built here: the WhatsApp text
 * carries name, phone, clinic and date only, and the analytics placement is a page-area name.
 */

/** The form as typed: every field a string, empty when not given. */
export interface ConsultationValues {
  name: string;
  /** The bare 10 digits, as the shop checkout holds them: the field shows a fixed "+91". */
  phone: string;
  email: string;
  visitType: string;
  concern: string;
  location: string;
  preferredDate: string;
}

export type ConsultationField = keyof ConsultationValues;

/** Field order on the page, so focus goes to the first invalid one. */
export const FIELD_ORDER: readonly ConsultationField[] = [
  "name",
  "phone",
  "email",
  "visitType",
  "concern",
  "location",
  "preferredDate",
];

const IST_OFFSET_MS = 330 * 60 * 1000;
/** Keva takes bookings for today and the next five days only (the chat and WhatsApp menus list the same days). */
const MAX_DAYS = 5;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The bookable range for the date input: today to 5 days ahead, in India time. */
export function dateBounds(now: Date): { min: string; max: string } {
  const min = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return { min, max: addDaysIso(min, MAX_DAYS) };
}

/** The number as it is sent and shown: "+919876543210". India unless another country code is chosen. */
export function fullPhone(values: Pick<ConsultationValues, "phone">, country = "91"): string {
  return `+${country}${values.phone}`;
}

function realDate(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && addDaysIso(iso, 0) === iso;
}

/** Field → message for everything the visitor must fix; empty when the form can be sent. */
export function validateConsultation(
  values: ConsultationValues,
  now: Date = new Date(),
  /** The chosen country code without "+": India's rules for "91", the international ones elsewhere. */
  country = "91",
): Record<string, string> {
  const e = consultationCopy.errors;
  const errors: Record<string, string> = {};
  const name = values.name.trim();
  if (!name) errors.name = e.name;
  else if (name.length > PERSON_NAME_MAX) errors.name = e.nameLong;
  else if (!PERSON_NAME_RE.test(name)) errors.name = e.nameLetters;
  if (!validPhone(values.phone, country)) errors.phone = country === "91" ? e.phone : e.phoneIntl;
  if (checkEmail(values.email, { required: false }) !== null) errors.email = e.email;
  if (values.visitType !== "new" && values.visitType !== "followup") errors.visitType = e.visitType;
  const concern = values.concern.trim();
  if (!concern || concern.length > 120) errors.concern = e.concern;
  const location = values.location.trim();
  if (!location || location.length > 120) errors.location = e.location;
  const { min, max } = dateBounds(now);
  const date = values.preferredDate;
  if (!realDate(date) || date < min || date > max) errors.preferredDate = e.preferredDate;
  return errors;
}

/**
 * The request body: trimmed, an empty email left out, the honeypot sent empty. `whatsappUpdates` is the tick box
 * under the form; false means no WhatsApp message for this booking.
 */
export function toConsultationInput(
  values: ConsultationValues,
  website = "",
  whatsappUpdates = true,
  contactConsent = true,
  country = "91",
): ConsultationInput & { website: string; contactConsent: boolean } {
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  // contactConsent: the "authorise Keva to contact me" tick box, saved with the booking (not in the kit's type yet)
  const input: ConsultationInput & { website: string; contactConsent: boolean } = {
    name: values.name.trim(),
    phone: fullPhone(values, country),
    visitType: values.visitType === "followup" ? "followup" : "new",
    concern: values.concern.trim(),
    location: values.location.trim(),
    preferredDate: values.preferredDate,
    whatsappUpdates,
    contactConsent,
    website,
  };
  const email = opt(values.email);
  if (email) input.email = email;
  return input;
}

/** "2026-12-22" becomes "22 Dec 2026". */
export function formatBookingDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** The pre-filled WhatsApp message used when online booking is off or unreachable. Never the concern or note. */
export function whatsappHref(values: ConsultationValues, phoneDigits: string, country = "91"): string {
  const w = consultationCopy.whatsappMessage;
  const text = [
    w.heading,
    `${w.name}: ${values.name.trim()}`,
    `${w.phone}: ${fullPhone(values, country)}`,
    `${w.clinic}: ${values.location || "-"}`,
    `${w.date}: ${realDate(values.preferredDate) ? formatBookingDate(values.preferredDate) : "-"}`,
  ].join("\n");
  return `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(text)}`;
}

const PLACEMENT_RE = /^[a-z0-9-]{1,40}$/;

/** `?from=<placement>` for the "form opened" analytics event: a page-area name or nothing. */
export function placementFrom(search: string): string | null {
  const from = new URLSearchParams(search).get("from");
  return from && PLACEMENT_RE.test(from) ? from : null;
}

// ---- What the payment area shows ----

export interface Fees {
  clinicFee: number;
  onlineFee: number;
}

/** A saved booking whose payment is unfinished; `amount` is its order's own amount from the `pay` answer. */
export interface PaySession {
  appointmentId: string;
  token: string;
  amount: number;
}

export type FeeView = { kind: "loading" } | ({ kind: "fees" } & Fees) | { kind: "order"; amount: number };

export interface PaymentArea {
  /** `config` has not answered yet. */
  loading: boolean;
  /** Both fees, when `config` says online payment is on; else null. */
  fees: Fees | null;
  /** Online payment stopped on this page after a refused `pay`. */
  paymentOff: boolean;
  session: PaySession | null;
  /** The booking is saved but payment is no longer offered: only "Book without paying". */
  stopped: boolean;
  busy: null | "pay" | "verify" | "book" | "release";
}

/**
 * The fee box. Space is held only while `config` loads. Once an order exists it shows that order's amount, never the
 * fee read earlier (the fee may have changed in the admin since). No payment offered: no box.
 */
export function feeViewFor(a: PaymentArea): FeeView | null {
  if (a.session) return a.stopped ? null : { kind: "order", amount: a.session.amount };
  if (a.loading) return { kind: "loading" };
  if (a.fees && !a.paymentOff) return { kind: "fees", ...a.fees };
  return null;
}

/** The primary (submit) button's label. The amount on it after `pay` is the order's own amount. */
export function primaryLabel(a: PaymentArea): string {
  const t = consultationCopy.actions;
  if (a.busy === "pay") return t.opening;
  if (a.busy === "verify") return t.confirming;
  if (a.busy === "book") return t.sending;
  // Releasing the order is the second button's work, so this one keeps its label; only once payment is stopped is it
  // the one button left, doing the releasing itself (Keva, 26 Dec 2026).
  if (a.busy === "release" && a.stopped) return t.sending;
  if (a.session) return a.stopped ? t.bookWithoutPaying : t.tryAgain(formatInr(a.session.amount));
  if (a.fees && !a.paymentOff) return t.pay(formatInr(a.fees.onlineFee));
  return t.bookNow;
}

// ---- What the API's answers mean for the page ----

/** A refused call as the kit throws it (`ApiError`): no `status` means no answer at all (offline, CORS, DNS). */
export interface ApiFailure {
  status?: number;
  body?: { error?: string; fields?: unknown };
}

export const failureOf = (err: unknown): ApiFailure => (err && typeof err === "object" ? (err as ApiFailure) : {});

/** How long the page waits for a chat booking's link to open before offering to try again. */
export const LINK_TIMEOUT_MS = 15000;

/**
 * What a failed `link` call means. `invalid` only when the API does not know the link (404, or a malformed one); an
 * outage, a timeout or a rate limit is `retry`: the chat booking still exists, so the page keeps the link (and every
 * later submission goes to that booking) rather than sending the patient to book a second time.
 */
export function linkFailure(status: number | undefined): "expired" | "invalid" | "retry" {
  if (status === 410) return "expired";
  if (status === 404 || status === 400) return "invalid";
  return "retry";
}

/** The menu's thank-you texts from the link's answer, for the done screen: non-empty strings only. */
export function linkThanks(answer: unknown): string[] {
  const thanks = answer && typeof answer === "object" ? (answer as { thanks?: unknown }).thanks : undefined;
  if (!Array.isArray(thanks)) return [];
  return thanks.filter((t): t is string => typeof t === "string" && t.trim() !== "");
}

/** How long the page waits for `config` (the API may be waking up) before offering "Book now" anyway. */
export const CONFIG_TIMEOUT_MS = 8000;

export type ConfigResult =
  | { kind: "ok"; config: ConsultationConfig }
  | { kind: "failed"; status?: number }
  | { kind: "timeout" };

/** Calls `config` once, giving up after `ms`. Never rejects. */
export function loadConfig(fetchConfig: () => Promise<ConsultationConfig>, ms: number = CONFIG_TIMEOUT_MS): Promise<ConfigResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ConfigResult>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "timeout" }), ms);
  });
  const answer = fetchConfig().then(
    (config): ConfigResult => ({ kind: "ok", config }),
    (err): ConfigResult => {
      const { status } = failureOf(err);
      return typeof status === "number" ? { kind: "failed", status } : { kind: "failed" };
    },
  );
  return Promise.race([answer, timeout]).finally(() => clearTimeout(timer));
}

/**
 * `ready`: use the answer. `whatsapp`: bookings are switched off (404, or the answer says so). `book_only`: the API
 * did not answer in time, or failed (offline, 429, 5xx): offer "Book now" without payment; a `book` that then fails
 * offers WhatsApp with the details filled in.
 */
export function configMode(r: ConfigResult): "ready" | "whatsapp" | "book_only" {
  if (r.kind === "ok") return r.config.bookingEnabled ? "ready" : "whatsapp";
  if (r.kind === "failed" && r.status === 404) return "whatsapp";
  return "book_only";
}

export type PayFailure =
  | { kind: "rate_limited" }
  | { kind: "fields"; fields: ConsultationField[] }
  /** No answer, booking saved: try again. */
  | { kind: "offline_retry" }
  /** No answer, nothing saved: WhatsApp keeps the request. */
  | { kind: "offline_whatsapp" }
  /** The booking was refunded (409 `refunded`): it is closed, book again. */
  | { kind: "refunded" }
  /** Booking saved, payment not offered any more (502 on a retry, 404, mismatch): only "Book without paying". */
  | { kind: "stopped" }
  /** Nothing saved (payments off, fees not set, gateway down): offer "Book now" instead. */
  | { kind: "payment_off" };

/** What a refused `pay` means. `saved`: the page holds a booking from an earlier `pay` (this was a retry). */
export function payFailure({ status, body }: ApiFailure, saved: boolean): PayFailure {
  if (status === 429) return { kind: "rate_limited" };
  if (status === 400) {
    const fields = Array.isArray(body?.fields)
      ? body.fields.filter((f): f is ConsultationField => FIELD_ORDER.includes(f as ConsultationField))
      : [];
    if (fields.length) return { kind: "fields", fields };
  }
  if (status === undefined) return { kind: saved ? "offline_retry" : "offline_whatsapp" };
  if (status === 409 && body?.error === "refunded") return { kind: "refunded" };
  return { kind: saved ? "stopped" : "payment_off" };
}

/**
 * What a refused `verify` after a successful payment window means. The server also confirms by webhook, so offline,
 * rate limited, a gateway hiccup or "not yet captured" is `confirming`. A refused signature, an order we do not know
 * or an amount mismatch is `check`: staff look at it.
 */
export function verifyFailure({ status, body }: ApiFailure): "check" | "confirming" {
  return status === 400 || status === 404 || (status === 409 && body?.error === "mismatch") ? "check" : "confirming";
}

/** The done screen's "a copy is on its way" line: only with an email and a booking the server confirmed. */
export function emailCopyShown(v: { email: string; confirmed: boolean }): boolean {
  return v.confirmed && v.email.trim() !== "";
}

// ---- A chat booking's payment link ----

const PAY_LINK_RE = /^#pay=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{1,128})$/i;

/** `#pay=<appointmentId>.<token>` from the address, or null. The page removes it from the address once read. */
export function parsePayLink(hash: string): ConsultationLink | null {
  const m = PAY_LINK_RE.exec(hash);
  return m ? { appointmentId: m[1]!, token: m[2]! } : null;
}

/**
 * The page's clinic for a centre named in the chat ("BTM Layout" → "BTM Layout - Bangalore"): an exact name, then
 * one starting "<name> - " (place first, Keva 25 Dec 2026), then one ending " - <name>" (the older order, still on
 * earlier bookings), then one containing it. A centre the page does not list is kept as it is (`extra`), so
 * the form can still offer it.
 */
export function matchClinic(location: string, names: readonly string[]): { value: string; extra: boolean } {
  const want = location.trim().toLowerCase();
  if (!want) return { value: "", extra: false };
  const lower = names.map((n) => n.toLowerCase());
  // An earlier booking's "Bangalore - BTM Layout" is today's "BTM Layout - Bangalore".
  const [first, ...rest] = want.split(" - ");
  const swapped = rest.length ? `${rest.join(" - ")} - ${first}` : "";
  const at =
    [
      lower.indexOf(want),
      swapped ? lower.indexOf(swapped) : -1,
      lower.findIndex((n) => n.startsWith(`${want} - `)),
      lower.findIndex((n) => n.endsWith(` - ${want}`)),
      lower.findIndex((n) => n.includes(want)),
    ].find((i) => i >= 0) ?? -1;
  return at >= 0 ? { value: names[at]!, extra: false } : { value: location.trim(), extra: true };
}

/** The form's values from a chat booking. A concern the page does not list is left for the patient to choose. */
export function valuesFromLink(
  d: LinkDetails,
  names: readonly string[],
): { values: ConsultationValues; extraClinic: string | null } {
  const clinic = matchClinic(d.location, names);
  return {
    values: {
      name: d.name,
      phone: d.phone,
      email: d.email,
      visitType: d.visitType,
      concern: (CONCERNS as readonly string[]).includes(d.concern) ? d.concern : "",
      location: clinic.value,
      preferredDate: d.preferredDate,
    },
    extraClinic: clinic.extra ? clinic.value : null,
  };
}
