/*
 * The website chat's own words. The conversation itself (questions, options, answers) is Keva's WhatsApp
 * menu, served by the API (POST /v1/chat) from brand/whatsapp/flow.json, so one edit there changes WhatsApp
 * and the website together. Only what WhatsApp does not need lives here: the panel's labels, the step that
 * asks for the visitor's name and mobile (WhatsApp already knows who is writing), and the error lines.
 * It is a fixed menu, not AI.
 *
 * Keep this file free of imports that run code: the unit tests load it directly.
 */

/** A button under the thank-you message. `call` and `stories` take their address from content/site.ts. */
export interface ChatDoneAction {
  id: "call" | "stories" | "insurance" | "community";
  label: string;
}

/** A link offered next to the menu's options after the visitor taps a given option. */
export interface ChatShortcut {
  /** The option id in brand/whatsapp/flow.json. */
  afterChoice: string;
  label: string;
  href: string;
}

export const chatbot = {
  insuranceHref: "/medical-insurance",
  /**
   * Link for the "Ayurveda Community" button on the thank-you step. Empty hides the button.
   * TODO(Keva): add the community link (WhatsApp group or channel) once Keva shares it.
   */
  communityUrl: "",

  /** "Order Medicines Online" keeps WhatsApp's pharmacy guidance; on the website the store is one tap away too. */
  shortcuts: [{ afterChoice: "medicines", label: "Shop online instead", href: "/shop" }] as readonly ChatShortcut[],

  header: {
    title: "Keva Ayurveda",
    subtitle: "Book a visit or ask us anything",
    dialogLabel: "Chat with Keva Ayurveda",
    restart: "Start the chat again",
    close: "Close chat",
  },

  launcher: {
    label: "Book an appointment or chat with Keva Ayurveda",
    title: "Book an appointment",
    text: "Chat with our care team",
  },

  messages: {
    /** Said before the details form, when the menu is about to save a booking or an enquiry. */
    contact: "Thank you 🙏 Please share your name and mobile number so our team can confirm with you.",
    failed:
      "Sorry, we could not reach our team just now. Your answers are still here. Please try again, or call or WhatsApp us.",
    /** Shown in the bubble when the menu's WhatsApp link has no number yet (the site's own WhatsApp link is used). */
    whatsappLabel: "Chat with us on WhatsApp",
  },

  /** Read out by screen readers while the next message is on its way. */
  waiting: "Keva Ayurveda is typing",
  /** Read out by screen readers before each message. */
  speaker: { bot: "Keva Ayurveda:", user: "You:" },

  options: {
    group: "Choose an option",
    backToMenu: "Back to menu",
    send: "Send",
    actionsGroup: "What next",
    /** Read out by screen readers after a link that leaves the site. */
    newTab: "(opens in a new tab)",
    conversation: "Conversation",
  },

  /** The typed answer box (General Enquiry, policy number...). */
  typed: { label: "Your answer", placeholder: "Type your message" },

  fields: {
    name: { label: "Your name", placeholder: "Type your name" },
    phone: { label: "Mobile number", placeholder: "10-digit mobile number" },
    email: { label: "Email (optional)", placeholder: "name@example.com" },
    submit: "Send details",
  },

  /** Sits above the details form. Wording agreed in the plan; do not change it without Keva. */
  consent: "By sharing your number you agree that Keva Ayurveda may contact you about this request.",

  /** Inline validation text, by the codes src/lib/chatbot.ts returns. */
  errors: {
    typed: "Please type a message.",
    name: {
      required: "Please type your name.",
      too_short: "Your name needs at least 2 characters.",
      too_long: "Please keep your name to 60 characters or fewer.",
      invalid_chars: "Your name cannot contain < or >.",
    },
    phone: {
      required: "Please type your mobile number.",
      invalid: "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9, for example 98765 43210.",
    },
    email: {
      invalid: "That email address does not look right. Check it, or leave it empty.",
      too_long: "That email address is too long. Check it, or leave it empty.",
    },
  },

  /** Shown under a field when the server refuses a detail the chat itself accepted. */
  refused: {
    name: "Please check your name and send it again.",
    phone: "Please check your mobile number and send it again.",
    email: "Please check your email address, or leave it empty.",
  } as Record<string, string>,

  /** Buttons under the thank-you message. "Ayurveda Community" shows only when `communityUrl` is set. */
  doneActions: [
    { id: "call", label: "Call us" },
    { id: "stories", label: "Healing Stories" },
    { id: "insurance", label: "Insurance" },
    { id: "community", label: "Ayurveda Community" },
  ] as readonly ChatDoneAction[],

  /** Buttons under the "could not reach" message. */
  failedActions: { retry: "Try again", call: "Call us", whatsapp: "WhatsApp us" },

  /**
   * The card that ends a consultation booking, in place of the usual end buttons, when online payment is on.
   * Amounts arrive formatted (₹400) and come from the API's fees, never from here.
   */
  offer: {
    title: "Confirm your appointment",
    groupLabel: "How would you like to pay?",
    save: (amount: string) => `Save ${amount} when you pay online`,
    payNow: "Pay now",
    /** Read out by screen readers before the struck-through clinic fee. */
    insteadOf: "instead of",
    payAtCentre: "Pay at centre",
    opening: "Opening payment…",
    sending: "Booking…",
    booked: (location: string, date: string, amount: string) =>
      `Your appointment at ${location} on ${date} is booked. Please pay ${amount} at the centre.`,
    /** "Pay at centre" on a booking already paid online (paid in another tab, then back to the chat). */
    alreadyPaid: "Your payment is already received ✅",
    /** Asked after Pay at centre, in the menu's own words (the website chat skips it before the booking). */
    heard: "One last thing 🙂 How did you hear about us?",
    heardGroup: "How did you hear about us?",
    failed: "Sorry, that didn't go through. Please try again or call us.",
  },
} as const;

export type ChatbotContent = typeof chatbot;
