/*
 * The chat widget's logic, with no React and no wording in it: the step machine, the date window
 * (Asia/Kolkata), the checks on what the visitor types, and the timing of the "typing" effect.
 * The words come from src/content/chatbot.ts; the components in src/components/chat draw the result.
 * Tested in chatbot.test.ts.
 */

import type { AppointmentRequest } from "@store/storefront-kit";

/* ------------------------------------------------------------------ dates */

/** India has one time zone and no daylight saving: UTC+5:30 all year. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** The first and last day a visit can be asked for, counted from today. The API applies the same limits. */
export const MIN_DAYS_AHEAD = 7;
export const MAX_DAYS_AHEAD = 60;

const ymd = (utc: Date) => utc.toISOString().slice(0, 10);

/** Today's date in India, as `YYYY-MM-DD`, whatever the visitor's own time zone is. */
export function istToday(now: Date): string {
  return ymd(new Date(now.getTime() + IST_OFFSET_MS));
}

/** A real calendar date in `YYYY-MM-DD` form, as UTC midnight; null for anything else. */
function parseYmd(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || ymd(date) !== value ? null : date;
}

export function addDays(value: string, days: number): string {
  const date = parseYmd(value);
  if (!date) return value;
  return ymd(new Date(date.getTime() + days * DAY_MS));
}

/** `2026-12-09` → `Wed 9 Dec`. Returns the input unchanged when it is not a date. */
export function dateLabel(value: string): string {
  const date = parseYmd(value);
  if (!date) return value;
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** `min` and `max` for the date picker: 7 to 60 days after today in India, both included. */
export function dateBounds(now: Date): { min: string; max: string } {
  const today = istToday(now);
  return { min: addDays(today, MIN_DAYS_AHEAD), max: addDays(today, MAX_DAYS_AHEAD) };
}

export type DateError = "required" | "out_of_range";

export function validateDate(value: string, now: Date): DateError | null {
  if (!value) return "required";
  if (!parseYmd(value)) return "out_of_range";
  const { min, max } = dateBounds(now);
  // Same-format ISO dates compare correctly as text.
  return value < min || value > max ? "out_of_range" : null;
}

/* ------------------------------------------------------------- validation */

export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const EMAIL_MAX = 254;
/** The API keeps at most this much of a request's `location`. */
export const LOCATION_MAX = 120;

export type NameError = "required" | "too_short" | "too_long" | "invalid_chars";

export function validateName(raw: string): NameError | null {
  const name = raw.trim();
  if (!name) return "required";
  if (/[<>]/.test(name)) return "invalid_chars";
  if (name.length < NAME_MIN) return "too_short";
  if (name.length > NAME_MAX) return "too_long";
  return null;
}

/**
 * The 10-digit mobile number in what was typed, or null. Accepts `9876543210`, `09876543210` and
 * `+919876543210`, with spaces or dashes anywhere; the number must start with 6, 7, 8 or 9.
 */
export function normalisePhone(raw: string): string | null {
  const compact = raw.trim().replace(/[\s-]/g, "");
  const match = /^(?:\+91|0)?([6-9]\d{9})$/.exec(compact);
  return match ? match[1]! : null;
}

export type PhoneError = "required" | "invalid";

export function validatePhone(raw: string): PhoneError | null {
  if (!raw.trim()) return "required";
  return normalisePhone(raw) ? null : "invalid";
}

export type EmailError = "required" | "invalid" | "too_long";

/** For an email the visitor chose to give. Skipping is a separate choice, not an empty value. */
export function validateEmail(raw: string): EmailError | null {
  const email = raw.trim();
  if (!email) return "required";
  if (email.length > EMAIL_MAX) return "too_long";
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>.]{2,}$/.test(email) && !email.includes("..") ? null : "invalid";
}

/* ------------------------------------------------------------- typing feel */

/** How long the three dots show before a message: longer for longer text, 400 to 900 ms. */
export function typingDelayMs(text: string): number {
  return Math.round(Math.min(900, Math.max(400, 300 + text.length * 6)));
}

/** Gap between words as a message is revealed; the whole message takes at most about 1.1 s. */
export function wordRevealMs(wordCount: number): number {
  return Math.min(55, Math.floor(1100 / Math.max(1, wordCount)));
}

export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/* ------------------------------------------------------------ step machine */

/** The steps that collect one answer each, in the order they are asked. */
export const ANSWER_STEPS = ["enquiry", "branch", "date", "name", "phone", "email"] as const;
export type AnswerStep = (typeof ANSWER_STEPS)[number];

/**
 * `shop`: the visitor chose "Order Medicine Online" and is sent to the store; nothing is saved.
 * `submitting`: every answer is in and the request is being saved.
 */
export type ChatStep = AnswerStep | "shop" | "submitting" | "done" | "failed";

/** The enquiry choice that leaves the chat for the store. */
export const SHOP_CHOICE = "shop";

/** Answers so far, by step. `email` is an empty string when the visitor skipped it. */
export type ChatAnswers = Partial<Record<AnswerStep, string>>;

export interface ChatMessage {
  id: number;
  from: "bot" | "user";
  text: string;
  /** False while a bot message is still waiting for, or playing, its typing effect. */
  settled: boolean;
}

export interface ChatState {
  step: ChatStep;
  answers: ChatAnswers;
  messages: ChatMessage[];
  /** Answers the server refused; each is asked for again at its own step. */
  fieldErrors: Partial<Record<AnswerStep, true>>;
}

/** The bot's lines; `content/chatbot.ts` → `chatbot.messages` has this shape. */
export interface ChatScript {
  greeting: string;
  shop: string;
  prompts: Record<Exclude<AnswerStep, "enquiry">, string>;
  recheck: Record<AnswerStep, string>;
  done: string;
  failed: string;
}

export type ChatAction =
  /** The visitor answered the current step. `label` is what their bubble shows. */
  | { type: "answer"; step: AnswerStep; value: string; label: string }
  /** A bot message finished its typing effect. */
  | { type: "settle"; id: number }
  | { type: "saved" }
  /** `fields`: the names of the request fields the API refused, when it sent any. */
  | { type: "save_failed"; fields?: readonly string[] | null }
  | { type: "retry" }
  | { type: "restart" };

/** Request field name → the step that collects it. */
const FIELD_STEP: Record<string, AnswerStep> = {
  topic: "enquiry",
  location: "branch",
  preferredDate: "date",
  name: "name",
  phone: "phone",
  email: "email",
};

const fill = (text: string, state: Pick<ChatState, "answers">) =>
  text.replaceAll("{name}", (state.answers.name ?? "").trim());

function say(messages: ChatMessage[], from: ChatMessage["from"], text: string): ChatMessage[] {
  const id = (messages[messages.length - 1]?.id ?? 0) + 1;
  return [...messages, { id, from, text, settled: from === "user" }];
}

export function initialChatState(script: ChatScript): ChatState {
  return {
    step: "enquiry",
    answers: {},
    messages: say([], "bot", script.greeting),
    fieldErrors: {},
  };
}

/** The first step that still needs an answer (none yet, or the server refused it); else `submitting`. */
export function nextStep(state: Pick<ChatState, "answers" | "fieldErrors">): ChatStep {
  for (const step of ANSWER_STEPS) {
    if (state.answers[step] === undefined || state.fieldErrors[step]) return step;
  }
  return "submitting";
}

/** True once every message has been shown in full, so the current step's controls can appear. */
export function isSettled(state: ChatState): boolean {
  return state.messages.every((m) => m.settled);
}

export function chatReducer(script: ChatScript, state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "answer": {
      // A second click on an option that is already on its way out must not answer the next step.
      if (action.step !== state.step) return state;
      const messages = say(state.messages, "user", action.label);

      if (action.step === "enquiry" && action.value === SHOP_CHOICE) {
        return { ...state, step: "shop", answers: {}, fieldErrors: {}, messages: say(messages, "bot", script.shop) };
      }

      const answers = { ...state.answers, [action.step]: action.value };
      const fieldErrors = { ...state.fieldErrors };
      delete fieldErrors[action.step];
      const step = nextStep({ answers, fieldErrors });
      const next: ChatState = { ...state, step, answers, fieldErrors, messages };
      if (step === "submitting") return next;
      // Still inside the answer steps, so `step` is one of them and never "enquiry" (just answered or earlier).
      const prompt = fieldErrors[step as AnswerStep]
        ? script.recheck[step as AnswerStep]
        : script.prompts[step as Exclude<AnswerStep, "enquiry">];
      return { ...next, messages: say(messages, "bot", fill(prompt ?? script.recheck[step as AnswerStep], next)) };
    }

    case "settle": {
      if (!state.messages.some((m) => m.id === action.id && !m.settled)) return state;
      return { ...state, messages: state.messages.map((m) => (m.id === action.id ? { ...m, settled: true } : m)) };
    }

    case "saved": {
      if (state.step !== "submitting") return state;
      const next: ChatState = { ...state, step: "done", fieldErrors: {} };
      return { ...next, messages: say(state.messages, "bot", fill(script.done, next)) };
    }

    case "save_failed": {
      if (state.step !== "submitting") return state;
      const fieldErrors: ChatState["fieldErrors"] = {};
      for (const field of action.fields ?? []) {
        const step = FIELD_STEP[field];
        if (step) fieldErrors[step] = true;
      }
      const step = nextStep({ answers: state.answers, fieldErrors });
      if (step === "submitting") {
        // Nothing the visitor can correct (network, server, switched off): keep the answers, offer retry.
        return { ...state, step: "failed", fieldErrors: {}, messages: say(state.messages, "bot", script.failed) };
      }
      return {
        ...state,
        step,
        fieldErrors,
        messages: say(state.messages, "bot", script.recheck[step as AnswerStep]),
      };
    }

    case "retry":
      return state.step === "failed" ? { ...state, step: "submitting" } : state;

    case "restart":
      return initialChatState(script);
  }
}

/* ------------------------------------------------------------- the request */

/** The enquiry choices that are saved, and what kind of request each one is. */
const REQUEST_KIND: Record<string, NonNullable<AppointmentRequest["kind"]>> = {
  consultation: "appointment",
  treatment: "appointment",
  general_enquiry: "enquiry",
};

/**
 * The finished answers as a `POST /v1/appointments` body. The endpoint refuses unknown keys, so
 * this is everything that is sent (the kit adds the empty honeypot). `topic` is the visitor's
 * enquiry choice in words, e.g. "General Enquiry".
 */
export function appointmentRequest(answers: ChatAnswers, topic: string): AppointmentRequest {
  const email = answers.email?.trim();
  return {
    source: "chatbot",
    kind: REQUEST_KIND[answers.enquiry ?? ""] ?? "appointment",
    topic,
    location: answers.branch ?? "",
    preferredDate: answers.date ?? "",
    name: (answers.name ?? "").trim(),
    phone: answers.phone ?? "",
    ...(email ? { email } : {}),
  };
}

/**
 * The field names a refused request carries (`400 { fields: string[] }`), or null when the failure
 * was anything else (network, 404 while bookings are off, 429, 5xx).
 */
export function refusedFields(err: unknown): string[] | null {
  const e = err as { status?: unknown; body?: { fields?: unknown } } | null;
  if (!e || e.status !== 400 || !Array.isArray(e.body?.fields)) return null;
  const fields = e.body.fields.filter((f): f is string => typeof f === "string");
  return fields.length ? fields : null;
}
