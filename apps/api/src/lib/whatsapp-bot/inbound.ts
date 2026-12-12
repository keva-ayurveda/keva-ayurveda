/**
 * Pure helpers for incoming WhatsApp messages on their way to the menu runner (./runner):
 * which session a message belongs to, what the runner is given, and when a booking is a repeat.
 * No database and no network, so all of it is unit-tested (src/whatsapp-bot-process.test.ts).
 */
import type { Answer, BotInput, Effect } from './runner';

/** The answer id a typed reply is stored under (its text is the answer's title). */
export const TYPED_ID = 'typed';

/** The fields of a Cloud API `messages[]` item the bot reads. Everything is optional: never trust shape. */
export interface InboundMessage {
  id?: string;
  /** The sender's phone (digits, no "+"). Meta may omit it for users who hide their number. */
  from?: string;
  /** The sender's business-scoped user id (BSUID). */
  from_user_id?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string; description?: string };
  };
  /** A quick-reply tap on a template button (e.g. "Need help?" on an order update). */
  button?: { text?: string; payload?: string };
  context?: { id?: string };
}

/** A Cloud API `contacts[]` item. */
export interface InboundContact {
  wa_id?: string;
  user_id?: string;
  profile?: { name?: string };
}

export type SessionKeyKind = 'bsuid' | 'phone';

/**
 * The session a message belongs to: the BSUID, and only when Meta sent none, the phone. The kind
 * is stored so a phone key is never sent to Meta as a `recipient`.
 */
export function sessionKeyOf(message: InboundMessage): { userId: string; kind: SessionKeyKind } | null {
  const bsuid = message.from_user_id?.trim();
  if (bsuid) return { userId: bsuid, kind: 'bsuid' };
  const phone = message.from?.trim();
  if (phone) return { userId: phone, kind: 'phone' };
  return null;
}

/** The `contacts[]` entry for this message's sender; the only one when it is unambiguous. */
export function contactFor(message: InboundMessage, contacts: InboundContact[] | undefined): InboundContact | undefined {
  const list = Array.isArray(contacts) ? contacts : [];
  const hit = list.find(
    (c) =>
      (message.from_user_id && c.user_id === message.from_user_id) || (message.from && c.wa_id === message.from),
  );
  return hit ?? (list.length === 1 ? list[0] : undefined);
}

/**
 * What the runner gets for a message:
 * - `step` with a reply id (button or list tap) or the typed text. A tap never carries its title as
 *   text, so a renamed option can't be matched by a stale title.
 * - `reset`: a template quick-reply tap (the COD branch has already taken its own) or a first
 *   "request_welcome" open. The bot starts again from the start node.
 * - `ignore`: reactions and system notices, which deserve no reply.
 * Anything else (a photo, a voice note, a location) steps with no input, so the customer gets the
 * fallback text and the current question again.
 */
export type RunnerInput = { kind: 'step'; input: BotInput } | { kind: 'reset' } | { kind: 'ignore' };

const IGNORED_TYPES = new Set(['reaction', 'system', 'unsupported', 'ephemeral', 'errors']);

export function toRunnerInput(message: InboundMessage): RunnerInput {
  const type = message.type;
  if (type && IGNORED_TYPES.has(type)) return { kind: 'ignore' };
  if (type === 'button' || type === 'request_welcome') return { kind: 'reset' };
  if (type === 'interactive') {
    const id = message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id;
    return { kind: 'step', input: id ? { replyId: id } : {} };
  }
  const text = message.text?.body;
  if (typeof text === 'string') return { kind: 'step', input: { text } };
  return { kind: 'step', input: {} };
}

// ---- Bookings ----

export interface AppointmentDraft {
  kind: 'appointment' | 'enquiry' | 'callback';
  preferredDate: string | null;
  location: string | null;
  topic: string | null;
  heardFrom: string | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The appointment columns a `save` effect fills. A date that is not `YYYY-MM-DD` is dropped. */
export function draftFromSave(effect: Extract<Effect, { type: 'save' }>): AppointmentDraft {
  const { preferredDate, location, topic, source } = effect.fields;
  return {
    kind: effect.kind,
    preferredDate: preferredDate && ISO_DATE.test(preferredDate) ? preferredDate : null,
    location: location ?? null,
    topic: topic ?? null,
    heardFrom: source ?? null,
  };
}

/**
 * The answers a hand-off's call-back request keeps: the session's answers before the step, plus
 * any the step added. A "human" button tap clears the session (`after` is empty), so `before`
 * holds them; a hand-off node reached by answering keeps that last answer from `after`.
 */
export function callbackAnswers(
  before: Record<string, Answer> | undefined,
  after: Record<string, Answer> | undefined,
): Record<string, Answer> {
  return { ...(before ?? {}), ...(after ?? {}) };
}

/** A repeated tap (or Meta redelivering a message) must not book twice. */
export const SAVE_DEDUPE_MS = 10 * 60_000;

/**
 * True when the same customer saved an identical booking within the dedupe window. `recent` is
 * that customer's (same waUserId) recent appointments; the caller filters by customer.
 */
/** A stored appointment as the dedupe check reads it. */
export interface RecentAppointment {
  kind: string;
  preferredDate: string | null;
  location: string | null;
  topic: string | null;
  heardFrom: string | null;
  createdAt: Date;
  /** The stored answers; only typed ones are compared. */
  answers?: unknown;
}

/** The typed answers of a booking as one comparable string ("" when there are none). */
function typedKey(answers: unknown): string {
  if (!answers || typeof answers !== 'object') return '';
  const typed = Object.entries(answers as Record<string, Partial<Answer> | undefined>)
    .filter(([, a]) => a?.id === TYPED_ID)
    .map(([k, a]) => [k, a?.title ?? ''])
    .sort(([a], [b]) => (a! < b! ? -1 : a! > b! ? 1 : 0));
  return typed.length ? JSON.stringify(typed) : '';
}

export function isDuplicateSave(
  draft: AppointmentDraft,
  recent: readonly RecentAppointment[],
  now: Date,
  windowMs = SAVE_DEDUPE_MS,
  /** The new booking's answers: two enquiries that differ only in what was typed are both kept. */
  answers?: Record<string, Answer>,
): boolean {
  const typed = typedKey(answers);
  return recent.some(
    (r) =>
      now.getTime() - r.createdAt.getTime() <= windowMs &&
      r.kind === draft.kind &&
      r.preferredDate === draft.preferredDate &&
      r.location === draft.location &&
      r.topic === draft.topic &&
      r.heardFrom === draft.heardFrom &&
      typedKey(r.answers) === typed,
  );
}

// ---- Logging ----

/** "IN.abcdef123456" → "…3456". Enough to correlate log lines, not enough to identify anyone. */
export function maskId(id: string | null | undefined): string {
  if (!id) return '-';
  return id.length <= 4 ? '****' : `…${id.slice(-4)}`;
}

/**
 * A loggable error: class and code only. Messages can quote customer data (SQL values, text), so a
 * message is kept only when it is one of our own snake_case codes ("whatsapp_not_configured").
 */
export function safeError(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: unknown; code?: unknown; message?: unknown };
    const name = typeof e.name === 'string' ? e.name : 'Error';
    if (e.code != null) return `${name}:${String(e.code)}`;
    if (typeof e.message === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(e.message)) return `${name}:${e.message}`;
    return name;
  }
  return 'unknown';
}
