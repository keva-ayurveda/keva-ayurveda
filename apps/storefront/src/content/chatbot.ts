/*
 * The website chat: its script, branch list and every word it shows. It is a fixed script, not AI.
 * The components in src/components/chat only render what is written here, and src/lib/chatbot.ts
 * holds the logic (step order, dates, validation). Plan: docs/plans/2026-12-06-chatbot.md.
 *
 * Keep this file free of imports that run code: the unit tests load it directly.
 */

/** What the visitor can pick first. `shop` only sends them to the online store; nothing is saved. */
export type ChatEnquiryChoice = "consultation" | "treatment" | "general_enquiry" | "shop";

export interface ChatOption<V extends string = string> {
  value: V;
  label: string;
}

/** A button under the thank-you message. `call` and `stories` take their address from content/site.ts. */
export interface ChatAction {
  id: "call" | "stories" | "insurance" | "community";
  label: string;
}

/**
 * Centres offered in the chat, in this order. The chosen one is saved as the request's location
 * (the API keeps up to 120 characters; checked by a unit test).
 * Nagarbhavi, Mysore and Online Consultation come from the site's clinic list.
 * TODO(Keva): Hesarghatta's landmark was cut off in the reference screenshot; add it once confirmed.
 */
export const chatBranches: readonly string[] = [
  "BTM Layout - Near Central Silk Board",
  "HSR Layout - Near BDA Complex",
  "Indiranagar - Near Barbeque Nation",
  "JP Nagar 7th Phase - Opp Neighbourhood Hospital",
  "Whitefield - Beside OSSR Kids Pre School",
  "Marathahalli",
  "Hesarghatta",
  "Nagarbhavi",
  "Mysore",
  "Online Consultation",
];

export const chatEnquiryOptions: readonly ChatOption<ChatEnquiryChoice>[] = [
  { value: "consultation", label: "Consultation" },
  { value: "treatment", label: "Treatment" },
  { value: "shop", label: "Order Medicine Online" },
  { value: "general_enquiry", label: "General Enquiry" },
];

export const chatbot = {
  /** Where "Order Medicine Online" goes. */
  shopHref: "/shop",
  insuranceHref: "/medical-insurance",
  /**
   * Link for the "Ayurveda Community" button on the thank-you step. Empty hides the button.
   * TODO(Keva): add the community link (WhatsApp group or channel) once Keva shares it.
   */
  communityUrl: "",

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

  /** What the bot says. `{name}` is filled in from the visitor's answers. */
  messages: {
    greeting: "Namaste! Welcome to Keva Ayurveda. How can we help you today?",
    shop: "Sure. Taking you to our online store now.",
    prompts: {
      branch: "Which Keva centre would you prefer?",
      date: "Which day would suit you? Visits can be requested from 7 days ahead.",
      name: "May I know your name?",
      phone: "Thank you, {name}. Which mobile number can our team reach you on?",
      email: "And your email address? You can skip this if you like.",
    },
    /** Said when the server refuses one answer and the visitor is asked for it again. */
    recheck: {
      enquiry: "Sorry, we could not read that choice. Please pick one again.",
      branch: "Sorry, we could not accept that centre. Please pick one again.",
      date: "Sorry, that date is not available. Please pick another day.",
      name: "Sorry, we could not accept that name. Please check it.",
      phone: "Sorry, we could not accept that mobile number. Please check it.",
      email: "Sorry, we could not accept that email address. Please check it or skip it.",
    },
    done: "Thank you, {name}. Your request has reached our team and we will contact you to confirm.",
    failed:
      "Sorry, we could not save your request just now. Your answers are still here. Please try again, or call or WhatsApp us.",
  },

  /** Shown while the request is being saved (also read out by screen readers). */
  saving: "Saving your request",
  /** Read out by screen readers before each message. */
  speaker: { bot: "Keva:", user: "You:" },

  options: {
    enquiryGroup: "How can we help",
    confirm: "Confirm",
    skipEmail: "Skip",
    /** The visitor's bubble when they skip the email step. */
    skippedEmail: "Skip",
    send: "Send",
    startAgain: "Start again",
    actionsGroup: "What next",
    /** Read out by screen readers after a link that leaves the site. */
    newTab: "(opens in a new tab)",
    conversation: "Conversation",
  },

  fields: {
    name: { label: "Your name", placeholder: "Type your name" },
    phone: { label: "Mobile number", placeholder: "10-digit mobile number" },
    email: { label: "Email address", placeholder: "name@example.com" },
    branch: { label: "Keva centre", placeholder: "Select a centre" },
    date: { label: "Preferred date" },
  },

  /** Sits above the mobile number input. Wording agreed in the plan; do not change it without Keva. */
  consent: "By sharing your number you agree that Keva Ayurveda may contact you about this request.",

  /** Inline validation text, by the codes src/lib/chatbot.ts returns. */
  errors: {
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
      required: "Type your email address, or choose Skip.",
      invalid: "That email address does not look right. Check it, or choose Skip.",
      too_long: "That email address is too long. Check it, or choose Skip.",
    },
    date: {
      required: "Please pick a date.",
      out_of_range: "Pick a date between 7 and 60 days from today.",
    },
  },

  /**
   * Shown under the field when the server refuses an answer the chat itself accepted (the server
   * only says which answer, not why).
   */
  refused: {
    enquiry: "Please choose one of the options again.",
    branch: "Please choose a centre from the list again.",
    date: "Please pick another date.",
    name: "Please check your name and send it again.",
    phone: "Please check your mobile number and send it again.",
    email: "Please check your email address, or choose Skip.",
  },

  /** Buttons under the thank-you message. "Ayurveda Community" shows only when `communityUrl` is set. */
  doneActions: [
    { id: "call", label: "Call us" },
    { id: "stories", label: "Healing Stories" },
    { id: "insurance", label: "Insurance" },
    { id: "community", label: "Ayurveda Community" },
  ] as readonly ChatAction[],

  /** Buttons under the "could not save" message. */
  failedActions: { retry: "Try again", call: "Call us", whatsapp: "WhatsApp us" },
} as const;

export type ChatbotContent = typeof chatbot;
