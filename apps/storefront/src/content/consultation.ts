/*
 * Book your consultation page (/book-consultation): option lists and every line of copy.
 * Client module, see CONSULTATION.md. The concern and "how did you hear" lists are the visible titles of the
 * WhatsApp bot's lists in brand/whatsapp/flow.json (both already end in an "Other" entry). The API checks these
 * fields by length only, so a change here needs no API deploy. No health claims on this page.
 */

/** The `clinics` entry (content/site.ts) that is not a place: payment is "later", not "at the clinic". */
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

export const HEARD_FROM = ["Google", "FB / Insta", "Patient Referral", "Others"] as const;

export const consultationCopy = {
  meta: {
    title: "Book your consultation",
    description:
      "Request a consultation with a Keva Ayurveda doctor at a clinic in Bengaluru or Mysore, or online. Pick a date and our team calls you to confirm the time.",
  },
  eyebrow: "Consultation",
  title: "Book your consultation",
  intro: "Tell us a little about yourself and pick a day that suits you. Our team calls you to confirm the time.",
  formTitle: "Your details",
  requiredNote: "Fields marked * are required.",

  fields: {
    name: { label: "Full name", placeholder: "Your name" },
    phone: { label: "Mobile number", hint: "10-digit mobile number, or with country code" },
    email: { label: "Email", hint: "We send a copy of your booking here" },
    visitType: { label: "Is this a new consultation or a follow-up?" },
    concern: { label: "What would you like to consult for?", placeholder: "Choose one" },
    note: { label: "Anything else we should know?", hint: "Up to 500 characters" },
    location: { label: "Clinic", placeholder: "Choose a clinic or online" },
    preferredDate: { label: "Preferred date", hint: "Today to 90 days ahead. We confirm the exact time with you." },
    heardFrom: { label: "How did you hear about us?", placeholder: "Choose one" },
  },

  errors: {
    name: "Please enter your name.",
    nameLong: "Please keep your name under 80 characters.",
    phone: "Please enter a 10-digit mobile number, or include the country code.",
    email: "Please enter a valid email address, or leave it empty.",
    visitType: "Please choose new consultation or follow-up.",
    concern: "Please choose what you would like to consult for.",
    note: "Please keep this under 500 characters.",
    location: "Please choose a clinic or online consultation.",
    preferredDate: "Please choose a date from today to 90 days ahead.",
    heardFrom: "Please choose one of the options.",
    summary: "Please check the highlighted fields.",
  },

  fee: {
    title: "Consultation fee",
    online: "Pay online",
    clinicStruck: (amount: string) => `${amount} at the clinic`,
    save: (amount: string) => `Save ${amount}`,
    /** Once an order exists: its own amount, never the fee read earlier. */
    orderTitle: "Amount to pay online",
    loading: "Checking the consultation fee…",
    secure: "Payments are processed by Razorpay. We never see your card or UPI details.",
  },

  actions: {
    pay: (amount: string) => `Pay ${amount} now`,
    payNoAmount: "Pay online now",
    bookNow: "Book now",
    bookOnline: "Book now, pay later",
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

  done: {
    title: (name: string) => `Thank you, ${name}. Your booking request is received.`,
    where: "Where",
    when: "Preferred date",
    payment: "Payment",
    paid: (amount: string) => `Paid ${amount}`,
    confirming: "Payment received, we are confirming it",
    check: "We could not confirm your payment here. Our team will check it and contact you.",
    payLaterClinic: "Pay at the clinic",
    payLaterOnline: "We share how to pay when we confirm",
    next: "Our assistant will contact you shortly to confirm the time.",
    email: "A copy of your booking is on its way to your email.",
    home: "Back to home",
  },

  /** The pre-filled WhatsApp message: name, phone, clinic and date only. */
  whatsappMessage: {
    heading: "Appointment request from the Keva Ayurveda website",
    name: "Name",
    phone: "Phone",
    clinic: "Clinic",
    date: "Preferred date",
  },

  reassurance: {
    title: "What happens next",
    steps: [
      { title: "We receive your request", text: "Your details go straight to our front desk." },
      { title: "We call you", text: "Our team calls or messages you on WhatsApp to confirm the time." },
      { title: "Your consultation", text: "Meet your doctor at the clinic, or online from home." },
    ],
    clinics: (count: number) => `${count} clinics in Bengaluru and Mysore, and online consultations`,
    callTitle: "Prefer to talk?",
    call: "Call us",
  },
} as const;
