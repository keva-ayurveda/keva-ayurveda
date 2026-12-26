import { consentCopy } from "./consent";

/** Copy for the timed enquiry popup (components/enquiry/enquiry-popup.tsx). */
export const enquiryCopy = {
  title: "How can we help you?",
  intro: "Leave your details and our team will call you back.",
  /** No titles on screen: the placeholder says what goes in, * marks what is required (Keva, 26 Dec 2026). Labels stay for screen readers. */
  fields: {
    name: { label: "Your name", placeholder: "Your name *" },
    phone: { label: "Mobile number", placeholder: "Mobile number *", placeholderIntl: "Mobile number *", country: "Country code" },
    clinic: { label: "Nearest clinic", empty: "Nearest clinic" },
    message: { label: "Your question", placeholder: "Your question" },
  },
  /** The two tick boxes: words shared with the consultation form (content/consent.ts). */
  consent: consentCopy.contact,
  updates: consentCopy.updates,
  submit: "Request a call back",
  sending: "Sending…",
  close: "Close enquiry form",
  errors: {
    // Short enough for one line under the field: the line is always there, so an error never moves the form.
    name: "Please enter your name.",
    nameLetters: "Please enter your name using letters only.",
    phone: "Enter a valid 10-digit mobile number.",
    phoneIntl: "Enter a valid mobile number.",
    message: "Please keep your question under 500 characters.",
    consent: "Please tick this so we can contact you.",
    invalid: "Please check your details, then try again.",
    failed: "We couldn't send that just now.",
    whatsapp: "Send your details on WhatsApp instead",
  },
  done: { title: "Thank you", text: "We have your enquiry and will call you shortly." },
  whatsappIntro: "Enquiry from the Keva Ayurveda website",
} as const;
