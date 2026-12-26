/*
 * Book your consultation page (/book-consultation): option lists and every line of copy.
 * Client module, see CONSULTATION.md. The concern and "how did you hear" lists are the visible titles of the
 * WhatsApp bot's lists in brand/whatsapp/flow.json (both already end in an "Other" entry). The API checks these
 * fields by length only, so a change here needs no API deploy. No health claims on this page.
 */

import { consentCopy } from "./consent";

/** The `clinics` entry (content/branches.ts) that is not a place. This page books clinic visits only, so it is left out. */
export const ONLINE_LOCATION = "Online Consultation";

export const VISIT_TYPES = [
  { value: "new", label: "New consultation" },
  { value: "followup", label: "Follow-up" },
] as const;

export const CONCERNS = [
  "Weight Management",
  "Back Pain/Spine & Joint",
  "Infertility",
  "PCOD / Women's Care",
  "Skin Care",
  "Hair Care",
  "Panchakarma",
  "Cholesterol",
  "Other",
] as const;

export const consultationCopy = {
  meta: {
    title: "Book your consultation",
    description:
      "Request a consultation with a Keva Ayurveda doctor at a clinic in Bengaluru or Mysore. Pick a date and our team calls you to confirm the time.",
  },
  title: "Book your consultation",
  intro: "Tell us a little about yourself and pick a day that suits you. Our team calls you to confirm the time.",
  formTitle: "Booking details",
  /** The side panel on wide screens (components/consultation/booking-panel.tsx). */
  panel: {
    lead: "Our team calls you to confirm the time.",
    facts: {
      quick: "Book in 60 seconds",
      call: "We call to confirm",
      clinics: (n: number) => `${n} clinics`,
    },
  },
  /** The shop checkout's sign-in line, word for word. Signing in fills name, email and phone. */
  signIn: { before: "Have an account?", link: "Sign in", after: "to fill in your details and keep this order in your account." },
  /** The same choice as the shop checkout's order updates. Unticked: no WhatsApp message for this booking. */
  whatsappUpdates: { label: consentCopy.updates },
  /** "Authorise Keva to contact me (overrides DND)": required, ticked to start with. */
  contactConsent: { label: consentCopy.contact, required: consentCopy.required },

  /** Each title sits on its box's top border line, * on what is required; the box shows an example (Keva, 26 Dec 2026). */
  fields: {
    name: { label: "Full name", placeholder: "Your name" },
    phone: { label: "Mobile number", placeholder: "98765 43210", country: "Country code" },
    email: { label: "Email", placeholder: "you@example.com" },
    visitType: { label: "Visit type", question: "Is this a new consultation or a follow-up?" },
    concern: { label: "Reason for consultation", placeholder: "Choose one" },
    location: { label: "Clinic", placeholder: "Choose a clinic" },
    preferredDate: { label: "Preferred date" },
  },

  errors: {
    name: "Please enter your name.",
    nameLong: "Please keep your name under 80 characters.",
    nameLetters: "Please enter your name using letters only.",
    phone: "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.",
    phoneIntl: "Please enter a valid mobile number.",
    email: "Please enter a valid email address, or leave it empty.",
    visitType: "Please choose new consultation or follow-up.",
    concern: "Please choose what you would like to consult for.",
    location: "Please choose a clinic.",
    preferredDate: "Please choose a date from today to 5 days ahead.",
    summary: "Please check the highlighted fields.",
  },

  fee: {
    /** On the pay button: "Pay now ₹400", then the clinic fee struck through. `insteadOf` is read out, not shown. */
    payNow: "Pay now",
    insteadOf: "instead of",
    /** Once an order exists: its own amount, never the fee read earlier. */
    orderTitle: "Amount to pay online",
    loading: "Checking the consultation fee…",
    secure: "Payments are processed by Razorpay. We never see your card or UPI details.",
  },

  actions: {
    pay: (amount: string) => `Pay ${amount} now`,
    payNoAmount: "Pay online now",
    bookNow: "Book now",
    bookClinic: "Book now, pay at the clinic",
    tryAgain: (amount: string) => `Try again: pay ${amount}`,
    bookWithoutPaying: "Book without paying",
    whatsapp: "Send my details on WhatsApp",
    sending: "Sending…",
    opening: "Opening payment…",
    confirming: "Confirming payment…",
  },

  status: {
    rateLimited: "Too many attempts. Please wait a minute and try again.",
    offline: "We could not reach our server. Check your connection and try again.",
    unavailable: "We could not send your booking just now.",
    whatsappInstead: "Send your details on WhatsApp instead",
    whatsappOpening: "Opening WhatsApp with your details…",
    whatsappMode: "Online booking is not available right now. Send your details on WhatsApp and our team will book you in.",
    paymentOff: "Online payment is not available right now. You can still book now and pay later.",
    paymentNotCompleted: "Payment not completed. Your booking is saved: try again, or book without paying.",
    paymentFailed: "The payment did not go through. Your booking is saved: try again, or book without paying.",
    paymentWindowFailed: "The payment window could not open. Your booking is saved: try again, or book without paying.",
    paymentStopped: "Online payment is not available right now. Your booking is saved: you can book without paying.",
    refunded: "This booking was refunded. Please book again.",
    detailsLocked: "Your details are saved with this booking.",
    somethingWrong: "Something went wrong. Please try again, or call us.",
  },

  /** A chat booking's payment link (#pay=…), from the website chat or WhatsApp. */
  link: {
    loading: "Loading your booking…",
    expired: "This payment link has expired. Please book again below.",
    invalid: "We couldn't open that payment link. Please book below.",
    /** The API did not answer (outage, timeout): the booking still exists, so no second booking. */
    failed: "We couldn't load your booking just now.",
    retry: "Try again",
    phoneLocked: "From your WhatsApp number",
  },

  done: {
    title: (name: string) => `Thank you, ${name}. Your booking request is received.`,
    where: "Where",
    when: "Preferred date",
    payment: "Payment",
    paid: (amount: string) => `Paid ${amount}`,
    confirming: "Payment received, we are confirming it",
    check: "We could not confirm your payment here. Our team will check it and contact you.",
    payLaterClinic: "Pay at the clinic",
    next: "Our assistant will contact you shortly to confirm the time.",
    email: "A copy of your booking is on its way to your email.",
    home: "Back to home",
    redirect: (seconds: number) =>
      `Taking you to the home page in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`,
    stay: "Stay on this page",
    /** The same screen in the side panel: it closes instead of going home. */
    close: "Close",
    closing: (seconds: number) => `Closing in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`,
    keepOpen: "Keep this open",
  },

  /**
   * "How did you hear about us?", asked only on the booking success screen (never in the website chat). The
   * answers are WhatsApp's menu's own, in its order (brand/whatsapp/flow.json, `consult_heard`); a test checks it.
   */
  heard: {
    question: "How did you hear about us?",
    options: ["Google", "FB / Insta", "Patient Referral", "Others"],
    thanks: "Thanks for letting us know.",
  },

  /** "Your appointments" on the account page. */
  mine: {
    title: "Your appointments",
    empty: "No appointments yet. Bookings you make while signed in, or with this account’s email or mobile number, show up here.",
    noClinic: "Consultation",
    book: "Book your consultation",
    error: "We couldn’t load your appointments. Refresh the page to try again.",
    preferred: (date: string) => `Preferred date: ${date}`,
    confirmedFor: (when: string) => `Confirmed for ${when}`,
    paid: (amount: string) => `Paid ${amount}`,
    paidPlain: "Paid",
    refunded: "Refunded",
    payAtClinic: "Pay at the clinic",
    notPaidYet: "Not paid yet",
    status: {
      new: "Requested",
      confirmed: "Confirmed",
      completed: "Completed",
      no_show: "Missed",
      cancelled: "Cancelled",
    },
  },

  /** The pre-filled WhatsApp message: name, phone, clinic and date only. */
  whatsappMessage: {
    heading: "Appointment request from the Keva Ayurveda website",
    name: "Name",
    phone: "Phone",
    clinic: "Clinic",
    date: "Preferred date",
  },
} as const;
