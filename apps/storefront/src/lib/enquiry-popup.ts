import { checkPersonName, VALIDATION_MESSAGES } from "@store/core";
import type { AppointmentRequest } from "@store/storefront-kit";
import { validPhone } from "./country-phone";
import { enquiryCopy } from "@/content/enquiry";

/*
 * The timed enquiry popup: it opens once per browser session, a set time after the visitor's first page.
 * Pure rules live here so they can be tested; the component is components/enquiry/enquiry-popup.tsx.
 */

/** How long after the first page of a session the popup opens. */
export const ENQUIRY_DELAY_MS = 12_000;
/** When the moment comes at a bad time (chat open, visitor typing, a page it must not cover): look again after this. */
export const ENQUIRY_RETRY_MS = 5_000;

/** sessionStorage: when this session's first page loaded (ms), so moving between pages doesn't restart the wait. */
export const ENQUIRY_START_KEY = "keva:enquiry-popup:start";
/** sessionStorage: set once the popup has opened (or was ruled out), so it never opens twice in a session. */
export const ENQUIRY_SEEN_KEY = "keva:enquiry-popup:seen";

/** Pages the popup never covers: the booking and payment steps, the cart, and the account and sign-in pages. */
const QUIET_PATHS = ["/book-consultation", "/checkout", "/cart", "/account", "/auth", "/track"];

export function quietPath(pathname: string): boolean {
  return QUIET_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Milliseconds still to wait, given when the session started. Never negative; a broken stored value waits in full. */
export function remainingDelay(startedAt: number, now: number, delay: number = ENQUIRY_DELAY_MS): number {
  if (!Number.isFinite(startedAt) || startedAt > now) return delay;
  return Math.max(0, delay - (now - startedAt));
}

// Country codes and phone rules live in lib/country-phone.ts, shared with the consultation form.
export { COUNTRY_CODES, typedPhone, validPhone } from "./country-phone";

export interface EnquiryValues {
  name: string;
  /** The country code without "+": "91" by default. */
  country: string;
  /** The number without the country code: India's bare 10 digits, as on the checkout. */
  phone: string;
  clinic: string;
  message: string;
  /** "Authorise Keva to contact me (overrides DND)": required, ticked to start with. */
  consent: boolean;
  /** "Send me booking and payment confirmations": optional, ticked to start with. */
  updates: boolean;
}

export const EMPTY_ENQUIRY: EnquiryValues = { name: "", country: "91", phone: "", clinic: "", message: "", consent: true, updates: true };

/** The API keeps an enquiry's question (its `topic`) to this many characters. */
export const ENQUIRY_MESSAGE_MAX = 500;

export type EnquiryErrorField = "name" | "phone" | "message" | "consent";

/**
 * Field → message for what the visitor must fix; empty when the enquiry can be sent. The rules are the shared
 * ones in @store/core (the API checks the same), with this popup's own wording.
 */
export function validateEnquiry(v: EnquiryValues): Partial<Record<EnquiryErrorField, string>> {
  const errors: Partial<Record<EnquiryErrorField, string>> = {};
  const name = checkPersonName(v.name);
  if (name) errors.name = name === VALIDATION_MESSAGES.required ? enquiryCopy.errors.name : enquiryCopy.errors.nameLetters;
  if (!validPhone(v.phone, v.country)) errors.phone = v.country === "91" ? enquiryCopy.errors.phone : enquiryCopy.errors.phoneIntl;
  if (v.message.trim().length > ENQUIRY_MESSAGE_MAX) errors.message = enquiryCopy.errors.message;
  if (!v.consent) errors.consent = enquiryCopy.errors.consent;
  return errors;
}

/** The two tick boxes, as the API saves them (answers._consent). Not in the kit's request type yet. */
type ConsentFields = { contactConsent: boolean; whatsappUpdates: boolean };

/** A hidden label on an enquiry, never shown to the visitor. The API accepts only these values. */
export type EnquiryTag = "swarnabindu_dates"; // swarnabindu dates enquiry (Keva-owned; see SWARNABINDU.md)

/** The body for POST /v1/appointments: saved as an enquiry, so the admin lists it under Enquiries. */
export function toEnquiryInput(v: EnquiryValues, website = "", tag?: EnquiryTag): AppointmentRequest & ConsentFields & { tag?: EnquiryTag } {
  const message = v.message.trim();
  return {
    kind: "enquiry",
    name: v.name.trim(),
    phone: `+${v.country}${v.phone}`,
    ...(message ? { topic: message } : {}),
    ...(v.clinic ? { location: v.clinic } : {}),
    contactConsent: v.consent,
    whatsappUpdates: v.updates,
    website,
    ...(tag ? { tag } : {}),
  };
}

/** The same details as a pre-filled WhatsApp message, for when the API can't take the enquiry. */
export function enquiryWhatsappHref(v: EnquiryValues, phoneDigits: string): string {
  const lines = [
    enquiryCopy.whatsappIntro,
    `Name: ${v.name.trim()}`,
    `Phone: +${v.country}${v.phone}`,
    ...(v.clinic ? [`Nearest clinic: ${v.clinic}`] : []),
    ...(v.message.trim() ? [`Enquiry: ${v.message.trim()}`] : []),
  ];
  return `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(lines.join("\n"))}`;
}

/** The window event a page button fires to open the enquiry popup; `detail` is what the enquiry is about, its tag and its clinic. */
export const ENQUIRY_OPEN_EVENT = "keva:open-enquiry";

/**
 * Open the enquiry popup from a button, with its "what would you like to ask about" box filled in and, from a
 * branch page, its clinic chosen.
 */
export function openEnquiry(message = "", tag?: EnquiryTag, clinic = ""): void {
  window.dispatchEvent(
    new CustomEvent<{ message: string; tag?: EnquiryTag; clinic: string }>(ENQUIRY_OPEN_EVENT, { detail: { message, tag, clinic } }),
  );
}
