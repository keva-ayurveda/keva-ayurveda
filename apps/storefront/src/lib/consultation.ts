import type { ConsultationInput } from "@store/storefront-kit";
import { formatInr } from "../components/store/cart/money";
import { consultationCopy, ONLINE_LOCATION } from "../content/consultation";

/*
 * Book your consultation page: pure rules (client module, see CONSULTATION.md). Mirrors the API's parser
 * (apps/api/src/lib/consultation.ts) so the visitor sees a mistake before sending; the API still decides.
 * Unit-tested in consultation.test.ts. No health data leaves through anything built here: the WhatsApp text
 * carries name, phone, clinic and date only, and the analytics placement is a page-area name.
 */

/** The form as typed: every field a string, empty when not given. */
export interface ConsultationValues {
  name: string;
  phone: string;
  email: string;
  visitType: string;
  concern: string;
  note: string;
  location: string;
  preferredDate: string;
  heardFrom: string;
}

export type ConsultationField = keyof ConsultationValues;

/** Field order on the page, so focus goes to the first invalid one. */
export const FIELD_ORDER: readonly ConsultationField[] = [
  "name",
  "phone",
  "email",
  "visitType",
  "concern",
  "note",
  "location",
  "preferredDate",
  "heardFrom",
];

const IST_OFFSET_MS = 330 * 60 * 1000;
const MAX_DAYS = 90;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The bookable range for the date input: today to 90 days ahead, in India time. */
export function dateBounds(now: Date): { min: string; max: string } {
  const min = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return { min, max: addDaysIso(min, MAX_DAYS) };
}

/** The API's phone rule (apps/api/src/lib/phone.ts): 10 digits, 0 + 10, or a country code, 11 to 15 digits. */
function phoneOk(raw: string): boolean {
  let digits = raw.replace(/\D/g, "");
  if (!digits) return false;
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.startsWith("00")) digits = digits.slice(2);
  return digits.length >= 11 && digits.length <= 15;
}

function realDate(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && addDaysIso(iso, 0) === iso;
}

/** Field → message for everything the visitor must fix; empty when the form can be sent. */
export function validateConsultation(values: ConsultationValues, now: Date = new Date()): Record<string, string> {
  const e = consultationCopy.errors;
  const errors: Record<string, string> = {};
  const name = values.name.trim();
  if (!name) errors.name = e.name;
  else if (name.length > 80) errors.name = e.nameLong;
  if (!phoneOk(values.phone) || values.phone.trim().length > 32) errors.phone = e.phone;
  const email = values.email.trim();
  if (email && (!EMAIL_RE.test(email) || email.length > 254)) errors.email = e.email;
  if (values.visitType !== "new" && values.visitType !== "followup") errors.visitType = e.visitType;
  const concern = values.concern.trim();
  if (!concern || concern.length > 120) errors.concern = e.concern;
  if (values.note.trim().length > 500) errors.note = e.note;
  const location = values.location.trim();
  if (!location || location.length > 120) errors.location = e.location;
  const { min, max } = dateBounds(now);
  const date = values.preferredDate;
  if (!realDate(date) || date < min || date > max) errors.preferredDate = e.preferredDate;
  if (values.heardFrom.trim().length > 80) errors.heardFrom = e.heardFrom;
  return errors;
}

/** The request body: trimmed, empty optional fields left out, the honeypot sent empty. */
export function toConsultationInput(values: ConsultationValues, website = ""): ConsultationInput & { website: string } {
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  const input: ConsultationInput & { website: string } = {
    name: values.name.trim(),
    phone: values.phone.trim(),
    visitType: values.visitType === "followup" ? "followup" : "new",
    concern: values.concern.trim(),
    location: values.location.trim(),
    preferredDate: values.preferredDate,
    website,
  };
  const email = opt(values.email);
  const note = opt(values.note);
  const heardFrom = opt(values.heardFrom);
  if (email) input.email = email;
  if (note) input.note = note;
  if (heardFrom) input.heardFrom = heardFrom;
  return input;
}

/** The "book without paying now" button: an online consultation pays later, a clinic visit pays there. */
export function secondaryLabel(location: string): string {
  return location === ONLINE_LOCATION ? consultationCopy.actions.bookOnline : consultationCopy.actions.bookClinic;
}

/** "2026-12-22" becomes "22 Dec 2026". */
export function formatBookingDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** The pre-filled WhatsApp message used when online booking is off or unreachable. Never the concern or note. */
export function whatsappHref(values: ConsultationValues, phoneDigits: string): string {
  const w = consultationCopy.whatsappMessage;
  const text = [
    w.heading,
    `${w.name}: ${values.name.trim()}`,
    `${w.phone}: ${values.phone.trim()}`,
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
  if (a.busy === "book" || a.busy === "release") return t.sending;
  if (a.session) return a.stopped ? t.bookWithoutPaying : t.tryAgain(formatInr(a.session.amount));
  if (a.fees && !a.paymentOff) return t.pay(formatInr(a.fees.onlineFee));
  return t.bookNow;
}
