/*
 * The website chat's logic, with no React and no wording in it. The conversation itself comes from the
 * API (POST /v1/chat), which runs the same menu as Keva's WhatsApp bot: this file keeps what has been said,
 * what the visitor can answer next, the checks on the details they type, and the timing of the "typing" dots.
 * The words come from src/content/chatbot.ts; the components in src/components/chat draw the result.
 * Tested in chatbot.test.ts.
 */

import type { ChatOffer, PayAtCentreResult } from "@store/storefront-kit";
import { formatInr } from "../components/store/cart/money";
import { chatbot } from "../content/chatbot";

/* ------------------------------------------------------- what the API sends */

export type ServerMessage =
  | { type: "text"; text: string }
  | { type: "image" | "video"; url: string; caption?: string }
  /** `url` is null while the menu has no WhatsApp number yet: the site's own WhatsApp link is used. */
  | { type: "link"; text: string; label: string; url: string | null };

export interface ChatOption {
  id: string;
  title: string;
  description?: string;
}

export type ChatReply =
  | { kind: "options"; options: ChatOption[] }
  | { kind: "text"; maxLength: number }
  /** A booking is waiting for the visitor's name and mobile number. */
  | { kind: "contact" }
  /** Nothing is asked: the site offers "back to menu". */
  | { kind: "none" };

export interface ChatTurn {
  state: string;
  messages: ServerMessage[];
  reply: ChatReply;
  /** A consultation booking this turn saved, offered for payment: "Pay now" or "Pay at centre". */
  offer?: ChatOffer;
  /** A booking this turn saved with no offer: ask "How did you hear about us?" for it. */
  ask?: { appointmentId: string; token: string };
}

export interface ContactDetails {
  name: string;
  phone: string;
  email?: string;
}

/** One request to POST /v1/chat. Without `state` the menu starts from the top. */
export interface ChatRequest {
  state?: string;
  input?: { text?: string; replyId?: string };
  contact?: ContactDetails;
}

/** The reply id that goes back to the menu (the runner's own footer button). */
export const MENU_ID = "__menu";

/* ------------------------------------------------------------- the state */

export type ChatEntry =
  | { id: number; from: "user"; text: string }
  | ({ id: number; from: "bot"; settled: boolean } & ServerMessage);

export interface ChatState {
  /** `idle`: nothing asked yet. `sending`: waiting for the API. `failed`: the last request did not go through. */
  status: "idle" | "sending" | "ready" | "failed";
  /** The API's signed conversation token, sent back with every answer. */
  token: string | null;
  reply: ChatReply | null;
  messages: ChatEntry[];
  /** The request to send again after a failure. */
  pending: ChatRequest | null;
  /** The id of the option the visitor last tapped (for shortcuts such as "Shop online"). */
  lastChoice: string | null;
  /** Contact fields the API refused, asked for again. */
  refused: string[];
  /** True right after the visitor's details were accepted: the thank-you actions show. */
  saved: boolean;
  /** The last booking offered for payment, until the visitor chooses how to pay (or starts again). */
  offer: ChatOffer | null;
  /** After Pay at centre: the booking whose "How did you hear about us?" is asked, until answered (or restarted). */
  heardFor: { appointmentId: string; token: string } | null;
}

export type ChatAction =
  /** A request went out. `label` is the visitor's bubble (none when the chat starts). */
  | { type: "send"; request: ChatRequest; label?: string; choice?: string }
  /**
   * `contactPrompt`: the site's own line, added before the details form when the menu asks for them. `heardQuestion`:
   * added last when the turn carries `ask`.
   */
  | { type: "received"; turn: ChatTurn; contactPrompt?: string; heardQuestion?: string }
  /** `fields`: contact fields the API refused, when that was the reason. */
  | { type: "failed"; fields?: string[] | null }
  | { type: "retry" }
  /** A bot message finished its typing effect. */
  | { type: "settle"; id: number }
  /**
   * The visitor chose to pay at the centre: `text` is the site's own confirmation, added as a bot message, then the
   * menu's thank-you, then `question` ("How did you hear about us?") when given.
   */
  | { type: "offerChosen"; text: string; question?: string }
  /** The visitor answered that question: their bubble, then the site's `text`. */
  | { type: "heardChosen"; choice: string; text: string }
  | { type: "restart" };

export function initialChatState(): ChatState {
  return {
    status: "idle",
    token: null,
    reply: null,
    messages: [],
    pending: null,
    lastChoice: null,
    refused: [],
    saved: false,
    offer: null,
    heardFor: null,
  };
}

function nextId(messages: ChatEntry[]): number {
  return (messages[messages.length - 1]?.id ?? 0) + 1;
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "send": {
      // A second tap while an answer is on its way must not send twice.
      if (state.status === "sending") return state;
      const messages = action.label
        ? [...state.messages, { id: nextId(state.messages), from: "user" as const, text: action.label }]
        : state.messages;
      return {
        ...state,
        status: "sending",
        messages,
        pending: action.request,
        lastChoice: action.choice ?? null,
        reply: null,
        refused: [],
        saved: false,
      };
    }

    case "received": {
      if (state.status !== "sending") return state;
      const messages = [...state.messages];
      for (const m of action.turn.messages) messages.push({ ...m, id: nextId(messages), from: "bot", settled: false });
      if (action.turn.reply.kind === "contact" && action.contactPrompt) {
        messages.push({ type: "text", text: action.contactPrompt, id: nextId(messages), from: "bot", settled: false });
      }
      const ask = action.turn.ask && action.heardQuestion ? action.turn.ask : null;
      if (ask) messages.push({ type: "text", text: action.heardQuestion!, id: nextId(messages), from: "bot", settled: false });
      return {
        ...state,
        status: "ready",
        token: action.turn.state,
        reply: action.turn.reply,
        messages,
        saved: !!state.pending?.contact,
        pending: null,
        // A turn without an offer (back to the menu, say) keeps the one still waiting for a choice.
        offer: action.turn.offer ?? state.offer,
        heardFor: ask ?? state.heardFor,
      };
    }

    case "failed": {
      if (state.status !== "sending") return state;
      // Details the API refused: ask for them again, with the reason under the field.
      if (action.fields?.length && state.pending?.contact) {
        return { ...state, status: "ready", reply: { kind: "contact" }, refused: action.fields, pending: null };
      }
      return { ...state, status: "failed" };
    }

    case "retry":
      return state.status === "failed" && state.pending ? { ...state, status: "sending" } : state;

    case "settle": {
      if (!state.messages.some((m) => m.id === action.id && m.from === "bot" && !m.settled)) return state;
      return {
        ...state,
        messages: state.messages.map((m) => (m.id === action.id && m.from === "bot" ? { ...m, settled: true } : m)),
      };
    }

    case "offerChosen": {
      if (!state.offer) return state;
      // The site's confirmation, then the menu's thank-you the API held back until this choice.
      const messages: ChatEntry[] = [
        ...state.messages,
        { type: "text", text: action.text, id: nextId(state.messages), from: "bot", settled: false },
      ];
      for (const m of state.offer.thanks ?? []) messages.push({ ...m, id: nextId(messages), from: "bot", settled: false });
      if (action.question) {
        messages.push({ type: "text", text: action.question, id: nextId(messages), from: "bot", settled: false });
      }
      const { appointmentId, token } = state.offer;
      return { ...state, messages, offer: null, heardFor: action.question ? { appointmentId, token } : null };
    }

    case "heardChosen": {
      if (!state.heardFor) return state;
      const messages: ChatEntry[] = [...state.messages, { id: nextId(state.messages), from: "user", text: action.choice }];
      messages.push({ type: "text", text: action.text, id: nextId(messages), from: "bot", settled: false });
      return { ...state, messages, heardFor: null };
    }

    case "restart":
      return initialChatState();
  }
}

/** True once every bot message has been shown in full, so the reply controls can appear. */
export function isSettled(state: ChatState): boolean {
  return state.messages.every((m) => m.from === "user" || m.settled);
}

/* ------------------------------------------------------------- the request */

/** An error from POST /v1/chat: `status` 0 for a network failure; `fields` for refused details. */
export class ChatRequestError extends Error {
  constructor(
    readonly status: number,
    readonly fields: string[] | null = null,
  ) {
    super(`chat request failed (${status})`);
  }
}

/** Send one answer. `website` is the honeypot, always empty from a person. */
export async function postChat(apiUrl: string, request: ChatRequest, signal?: AbortSignal): Promise<ChatTurn> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl.replace(/\/$/, "")}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...request, website: "" }),
      signal,
    });
  } catch {
    throw new ChatRequestError(0);
  }
  const body = (await res.json().catch(() => null)) as (Partial<ChatTurn> & { fields?: unknown }) | null;
  if (!res.ok || !body || typeof body.state !== "string" || !body.reply) {
    const fields = Array.isArray(body?.fields) ? body.fields.filter((f): f is string => typeof f === "string") : null;
    throw new ChatRequestError(res.status, res.status === 400 && fields?.length ? fields : null);
  }
  const offer = offerOf(body.offer);
  const ask = askOf(body.ask);
  return {
    state: body.state,
    messages: Array.isArray(body.messages) ? body.messages : [],
    reply: body.reply,
    ...(offer ? { offer } : {}),
    ...(ask ? { ask } : {}),
  };
}

/**
 * The API's offer, if it has every field the card needs; anything else shows the usual end of the chat. Its
 * thank-you keeps only the messages the chat can draw.
 */
function offerOf(raw: unknown): ChatOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const { thanks, ...o } = raw as Record<keyof ChatOffer, unknown>;
  const strings = [o.appointmentId, o.token, o.location, o.preferredDate, o.concern].every((v) => typeof v === "string");
  const fees = [o.clinicFee, o.onlineFee].every((v) => Number.isInteger(v) && (v as number) > 0);
  if (!strings || !fees) return null;
  const shown = Array.isArray(thanks) ? thanks.filter(isServerMessage) : [];
  return { ...(o as Omit<ChatOffer, "thanks">), ...(shown.length ? { thanks: shown } : {}) };
}

function askOf(raw: unknown): { appointmentId: string; token: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const { appointmentId, token } = raw as Record<string, unknown>;
  return typeof appointmentId === "string" && typeof token === "string" && appointmentId && token
    ? { appointmentId, token }
    : null;
}

function isServerMessage(m: unknown): m is ServerMessage {
  if (!m || typeof m !== "object") return false;
  const v = m as Record<string, unknown>;
  if (v.type === "text") return typeof v.text === "string";
  if (v.type === "image" || v.type === "video") {
    return typeof v.url === "string" && (v.caption === undefined || typeof v.caption === "string");
  }
  if (v.type === "link") {
    return typeof v.text === "string" && typeof v.label === "string" && (v.url === null || typeof v.url === "string");
  }
  return false;
}

/* ------------------------------------------------- paying for a chat booking */

/** The booking page with the booking's id and token after `#`, which the page reads and then removes. */
export function payLinkHref(o: ChatOffer): string {
  return `/book-consultation#pay=${o.appointmentId}.${o.token}`;
}

/** The card's amounts, in paise. No saving when the online fee is not lower. */
export function offerView(o: ChatOffer): { online: number; clinic: number; saving: number } {
  return { online: o.onlineFee, clinic: o.clinicFee, saving: Math.max(0, o.clinicFee - o.onlineFee) };
}

/** The chat's own message after "Pay at centre": booked, or already paid online when it was (nothing to pay there). */
export function payAtCentreReply(o: ChatOffer, result: PayAtCentreResult | undefined): string {
  if (result === "paid") return chatbot.offer.alreadyPaid;
  return chatbot.offer.booked(o.location, shortDate(o.preferredDate), formatInr(o.clinicFee));
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-23" → "Wed, 23 Dec": the way the menu lists its days. Anything else is shown as it came. */
export function shortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || Number.isNaN(d.getTime())) return isoDate;
  return `${WEEKDAYS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]}`;
}

/* ------------------------------------------------------------- validation */

export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const EMAIL_MAX = 254;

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

export type EmailError = "invalid" | "too_long";

/** The email is optional: empty is fine. */
export function validateEmail(raw: string): EmailError | null {
  const email = raw.trim();
  if (!email) return null;
  if (email.length > EMAIL_MAX) return "too_long";
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>.]{2,}$/.test(email) && !email.includes("..") ? null : "invalid";
}

/* ------------------------------------------------------------- typing feel */

/** How long the three dots show before a message: longer for longer text, 400 to 900 ms. */
export function typingDelayMs(text: string): number {
  return Math.round(Math.min(900, Math.max(400, 300 + text.length * 6)));
}

/* --------------------------------------------------- WhatsApp text formatting */

export type TextPart =
  | { kind: "text"; text: string }
  | { kind: "bold" | "italic" | "strike"; text: string }
  | { kind: "link"; text: string; href: string };

const URL_RE = /https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]/g;
const STYLE_RE = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
const STYLE_KIND = { "*": "bold", _: "italic", "~": "strike" } as const;

function styled(text: string, out: TextPart[]) {
  let at = 0;
  for (const m of text.matchAll(STYLE_RE)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
    const token = m[0];
    out.push({ kind: STYLE_KIND[token[0] as keyof typeof STYLE_KIND], text: token.slice(1, -1) });
    at = start + token.length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
}

/**
 * WhatsApp's own markup (*bold*, _italic_, ~strike~) and bare links, as parts to draw. Links to the
 * store's own site (`siteHosts`) become paths, so they stay on whichever address the visitor is using.
 */
export function formatWhatsappText(text: string, siteHosts: readonly string[] = []): TextPart[] {
  const out: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    if (start > at) styled(text.slice(at, start), out);
    const raw = m[0];
    let href = raw;
    try {
      const url = new URL(raw);
      if (siteHosts.includes(url.hostname)) href = `${url.pathname}${url.search}${url.hash}` || "/";
    } catch {
      // not a URL after all: keep it as written
    }
    out.push({ kind: "link", text: raw, href });
    at = start + raw.length;
  }
  if (at < text.length) styled(text.slice(at), out);
  return out;
}
