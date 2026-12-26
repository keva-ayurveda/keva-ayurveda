import { checkEmail, checkPersonName, IN_MOBILE_RE, VALIDATION_MESSAGES } from "@store/core";
import type { AppointmentRequest } from "@store/storefront-kit";
import { retreatForm } from "@/content/retreat";

/*
 * The Balkatmane retreat enquiry form. Pure rules live here so they can be tested; the form is
 * components/retreat/retreat-enquiry-form.tsx. It is saved through POST /v1/appointments as an
 * enquiry, so the admin lists it under Enquiries with the package, days and month in the topic.
 */

export interface RetreatValues {
  name: string;
  email: string;
  /** The bare 10 digits; "+91" is fixed in front, as on the checkout. */
  phone: string;
  month: string;
  package: string;
  days: string;
  consent: boolean;
}

export const EMPTY_RETREAT: RetreatValues = { name: "", email: "", phone: "", month: "", package: "", days: "", consent: false };

type Required = "name" | "email" | "phone" | "consent";

/**
 * Field → message for what the visitor must fix; empty when the enquiry can be sent. The rules are the shared
 * ones in @store/core (the API checks the same), with this form's own wording.
 */
export function validateRetreat(v: RetreatValues): Partial<Record<Required, string>> {
  const errors: Partial<Record<Required, string>> = {};
  const name = checkPersonName(v.name);
  if (name) errors.name = name === VALIDATION_MESSAGES.required ? retreatForm.errors.name : retreatForm.errors.nameLetters;
  if (checkEmail(v.email) !== null) errors.email = retreatForm.errors.email;
  if (!IN_MOBILE_RE.test(v.phone)) errors.phone = retreatForm.errors.phone;
  if (!v.consent) errors.consent = retreatForm.errors.consent;
  return errors;
}

/** What the visitor asked for, in one line: "Retreat enquiry: Skin Care, 9 days, travelling in March". */
export function retreatSummary(v: RetreatValues): string {
  const parts = [
    v.package || null,
    v.days ? `${v.days} days` : null,
    v.month ? `travelling in ${v.month}` : null,
  ].filter((p): p is string => p !== null);
  return parts.length ? `Retreat enquiry: ${parts.join(", ")}` : "Retreat enquiry";
}

/** The body for POST /v1/appointments: saved as an enquiry. */
export function toRetreatInput(v: RetreatValues, website = ""): AppointmentRequest {
  return {
    kind: "enquiry",
    name: v.name.trim(),
    phone: `+91${v.phone}`,
    email: v.email.trim(),
    topic: retreatSummary(v),
    location: retreatForm.location,
    website,
  };
}

/** The same details as a pre-filled WhatsApp message, for when the API can't take the enquiry. */
export function retreatWhatsappHref(v: RetreatValues, phoneDigits: string): string {
  const lines = [
    retreatForm.whatsappIntro,
    `Name: ${v.name.trim()}`,
    `Phone: +91${v.phone}`,
    `Email: ${v.email.trim()}`,
    retreatSummary(v),
  ];
  return `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(lines.join("\n"))}`;
}
