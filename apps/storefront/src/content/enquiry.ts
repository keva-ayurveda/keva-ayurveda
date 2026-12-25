import { consentCopy } from "./consent";

/** Copy for the timed enquiry popup (components/enquiry/enquiry-popup.tsx). */
export const enquiryCopy = {
  title: "How can we help you?",
  intro: "Leave your details and our team will call you back.",
  fields: {
    name: { label: "Your name", placeholder: "Full name" },
    phone: { label: "Mobile number" },
    clinic: { label: "Nearest clinic", empty: "Select a clinic" },
    message: { label: "What would you like to ask about?", placeholder: "For example: back pain, fees" },
  },
  /** The two tick boxes: words shared with the consultation form (content/consent.ts). */
  consent: consentCopy.contact,
  updates: consentCopy.updates,
  submit: "Request a call back",
  sending: "Sending…",
  close: "Close enquiry form",
  errors: {
    name: "Please enter your name.",
    phone: "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.",
    consent: consentCopy.required,
    invalid: "Please check your details, then try again.",
    failed: "We couldn't send that just now.",
    whatsapp: "Send your details on WhatsApp instead",
  },
  done: { title: "Thank you", text: "We have your enquiry and will call you shortly." },
  whatsappIntro: "Enquiry from the Keva Ayurveda website",
} as const;

/**
 * Copy for the booking popup (components/enquiry/booking-dialog.tsx), which took the enquiry popup's place: the same
 * timing and buttons, with the booking page's form inside. Field words, errors and the thank-you are the booking page's
 * own (content/consultation.ts); only the heading is the popup's.
 */
export const bookingPopupCopy = {
  /** "Book an appointment in just 60 sec", as in the announcement bar; the last part is highlighted. */
  title: "Book an appointment in",
  highlight: "just 60 sec",
  intro: "Tell us a little about yourself and pick a day that suits you. Our team calls you to confirm the time.",
  submit: "Book appointment",
  close: "Close",
  whatsapp: "Send my details on WhatsApp",
} as const;
