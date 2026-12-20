/**
 * The WhatsApp menu on the website's chat (Keva-only, like the rest of this folder's typed-answer code).
 *
 * The same stored flow (settings key `whatsapp_bot`) and the same pure runner (./runner) drive both channels,
 * so a menu change reaches WhatsApp and the website at once. What differs on the website:
 *   - the conversation lives in the browser, as a signed token (`sealState` / `openState`), not in `wa_sessions`;
 *   - WhatsApp knows who is writing, the website does not: when a step would save a booking, the save is held
 *     and the visitor is asked for their name and mobile first (`needContact`), then it is saved with
 *     source 'chatbot';
 *   - WhatsApp message bodies are turned into chat bubbles (`toWebMessages`) and the options of the step the
 *     visitor is on into tappable buttons (`replyFor`);
 *   - a hand-off only shows the "chat with us on WhatsApp" link: nobody takes the website chat over.
 *
 * Pure: no database, no network, no clock. apps/api/src/routes/chat.ts does the IO.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { normalizePhone } from '../phone';
import type { WhatsAppMessageBody } from '../whatsapp-messages';
import { MAX_TYPED_ANSWER, type WhatsappBotFlow } from './flow';
import { draftFromSave, type AppointmentDraft } from './inbound';
import { choicesOf, messagesOf, step, type Answer, type BotInput, type BotSession, type Effect } from './runner';

type SaveEffect = Extract<Effect, { type: 'save' }>;

// ---- What the browser is sent ----

export type WebMessage =
  | { type: 'text'; text: string }
  | { type: 'image' | 'video'; url: string; caption?: string }
  /** `url` is null while the flow still holds a placeholder number: the site uses its own WhatsApp link. */
  | { type: 'link'; text: string; label: string; url: string | null };

export interface WebOption {
  id: string;
  title: string;
  description?: string;
}

export type WebReply =
  | { kind: 'options'; options: WebOption[] }
  | { kind: 'text'; maxLength: number }
  /** A booking is waiting for the visitor's name and mobile. */
  | { kind: 'contact' }
  /** The step asks nothing (an end or a plain answer): the site offers "back to menu". */
  | { kind: 'none' };

export interface Contact {
  name: string;
  phone: string;
  email?: string;
}

/** A booking to insert: the same columns the WhatsApp side fills, plus the visitor's details. */
export interface WebSave extends AppointmentDraft {
  answers: Record<string, Answer>;
  contact: Contact;
  /** The menu offers payment for this booking (consultation module, see CONSULTATION.md). */
  payment?: WebPaymentOffer;
}

/** A save's payment offer as the site gets it: the held thank-you already in the site's message shape. */
export interface WebPaymentOffer {
  visitType?: string;
  node: string;
  thanks: WebMessage[];
}

// ---- The conversation, kept by the browser ----

export interface WebState {
  node: string;
  answers: Record<string, Answer>;
  /** ms since epoch: the runner's idle clock and the "shown at" date of a date list. */
  updatedAt: number;
  /** Given once per conversation; later bookings in the same chat reuse it. */
  contact?: Contact;
  /** Bookings held until the visitor gives their details, with the messages that follow them. */
  pending?: { saves: SaveEffect[]; outgoing: WhatsAppMessageBody[] };
}

/** Tokens older than this are ignored (the chat starts again); the runner's own idle reset is shorter. */
const STATE_MAX_AGE_MS = 24 * 60 * 60_000;

function key(secret: string): Buffer {
  return createHmac('sha256', secret).update('keva-web-chat-state').digest();
}

/** `base64url(json).base64url(hmac)`: the browser can read it but not change it. */
export function sealState(state: WebState, secret: string): string {
  const body = Buffer.from(JSON.stringify(state)).toString('base64url');
  const sig = createHmac('sha256', key(secret)).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/** The state in a token, or null when it is missing, forged, malformed or too old. */
export function openState(token: unknown, secret: string, now: Date): WebState | null {
  if (typeof token !== 'string' || token.length > 32_000) return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const want = createHmac('sha256', key(secret)).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const state = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as WebState;
    if (typeof state?.node !== 'string' || typeof state.updatedAt !== 'number') return null;
    if (now.getTime() - state.updatedAt > STATE_MAX_AGE_MS) return null;
    return state;
  } catch {
    return null;
  }
}

/**
 * The signing secret: derived from a server secret the API already has, so no new setting is needed.
 * Without one (local tests) a per-process key is used, and chats simply start again after a restart.
 */
let processSecret: string | null = null;
export function webChatSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.DATABASE_URL?.trim();
  if (configured) return configured;
  processSecret ??= randomBytes(32).toString('hex');
  return processSecret;
}

// ---- What the visitor sends ----

export const webChatBodySchema = z
  .object({
    state: z.string().max(32_000).optional(),
    input: z
      .object({
        text: z.string().max(MAX_TYPED_ANSWER * 2).optional(),
        replyId: z.string().max(64).optional(),
      })
      .strict()
      .optional(),
    contact: z
      .object({
        name: z.string().max(200),
        phone: z.string().max(32),
        email: z.string().max(300).optional(),
      })
      .strict()
      .optional(),
    /** Honeypot, as on the booking form: filled only by bots. */
    website: z.string().max(200).optional(),
  })
  .strict();

export type WebChatBody = z.infer<typeof webChatBodySchema>;

const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((v) => !/[<>]/.test(v)),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const normalized = normalizePhone(v);
      if (!normalized) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'not a valid phone number' });
        return z.NEVER;
      }
      return normalized;
    }),
  email: z
    .union([z.literal(''), z.string().trim().toLowerCase().email().max(254)])
    .optional()
    .transform((v) => (v ? v : undefined)),
});

/** The visitor's details, or the names of the fields that were refused. */
export function parseContact(raw: unknown): { ok: true; contact: Contact } | { ok: false; fields: string[] } {
  const parsed = contactSchema.safeParse(raw);
  if (parsed.success) return { ok: true, contact: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'contact')))];
  return { ok: false, fields };
}

// ---- WhatsApp bodies → chat bubbles ----

/** A link the flow still holds as a placeholder: a host without a dot (`SUPABASE_PUBLIC_URL`). */
function isPlaceholderMedia(url: string): boolean {
  try {
    return !new URL(url).hostname.includes('.');
  } catch {
    return true;
  }
}

/** `https://wa.me/910000000000`: the number staff answer on has not been given yet. */
function isPlaceholderWhatsapp(url: string): boolean {
  return /^https?:\/\/wa\.me\/(?:91)?0+\/?$/i.test(url.trim());
}

function joinHeader(header: string | undefined, body: string): string {
  return header ? `*${header}*\n\n${body}` : body;
}

/**
 * Bubbles for what the runner sends. A question's options are not repeated in the text: the site draws
 * them as buttons from `replyFor`. Media the flow does not have yet is left out with its caption, as is an empty text.
 */
export function toWebMessages(outgoing: readonly WhatsAppMessageBody[]): WebMessage[] {
  const out: WebMessage[] = [];
  for (const m of outgoing) {
    if (m.type === 'text') {
      if (m.text.body.trim()) out.push({ type: 'text', text: m.text.body });
    } else if (m.type === 'image' || m.type === 'video') {
      const media = m.type === 'image' ? m.image : m.video;
      // A caption introduces its picture or clip ("Here's a little about our Skin Care"): without the file,
      // the whole message is left out rather than a line that points at nothing.
      if (!isPlaceholderMedia(media.link)) {
        out.push({ type: m.type, url: media.link, ...(media.caption ? { caption: media.caption } : {}) });
      }
    } else {
      const i = m.interactive;
      const header = i.header?.type === 'text' ? i.header.text : undefined;
      if (i.type === 'cta_url') {
        const { display_text: label, url } = i.action.parameters;
        out.push({ type: 'link', text: i.body.text, label, url: isPlaceholderWhatsapp(url) ? null : url });
      } else {
        out.push({ type: 'text', text: joinHeader(header, i.body.text) });
      }
    }
  }
  return out;
}

const webFlows = new WeakMap<WhatsappBotFlow, WhatsappBotFlow>();

/**
 * The menu as the website chat runs it: every way into a `skipOnWeb` question leads to the step after it instead. The
 * question itself stays, so a chat sealed on it before a menu change can still answer it. Worked out once per menu.
 */
export function webFlow(flow: WhatsappBotFlow): WhatsappBotFlow {
  const cached = webFlows.get(flow);
  if (cached) return cached;
  const past = (name: string): string => {
    const seen = new Set<string>();
    let at = name;
    while (flow.nodes[at]?.skipOnWeb && !seen.has(at)) {
      seen.add(at);
      at = flow.nodes[at]!.prompt?.options[0]?.next ?? at;
    }
    return at;
  };
  const nodes = Object.fromEntries(
    Object.entries(flow.nodes).map(([name, n]) => [
      name,
      {
        ...n,
        ...(n.prompt ? { prompt: { ...n.prompt, options: n.prompt.options.map((o) => ({ ...o, next: past(o.next) })) } } : {}),
        ...(n.dynamic ? { dynamic: { ...n.dynamic, next: past(n.dynamic.next) } } : {}),
        ...(n.input
          ? {
              input: {
                ...n.input,
                next: past(n.input.next),
                ...(n.input.routes ? { routes: n.input.routes.map((r) => ({ ...r, next: past(r.next) })) } : {}),
              },
            }
          : {}),
      },
    ]),
  );
  const web: WhatsappBotFlow = { ...flow, start: past(flow.start), nodes };
  webFlows.set(flow, web);
  return web;
}

/** What the step the visitor is on waits for, as the site should offer it. */
export function replyFor(flow: WhatsappBotFlow, state: WebState): WebReply {
  if (state.pending) return { kind: 'contact' };
  const node = flow.nodes[state.node];
  if (!node) return { kind: 'none' };
  if (node.input) return { kind: 'text', maxLength: node.input.maxLength ?? MAX_TYPED_ANSWER };
  if (node.end) return { kind: 'none' };
  const choices = choicesOf(node, new Date(state.updatedAt));
  if (!choices) return { kind: 'none' };
  const described = new Map(node.prompt?.options.map((o) => [o.id, o.description]) ?? []);
  return {
    kind: 'options',
    options: choices.map(({ id, title }) => {
      const description = described.get(id);
      return description ? { id, title, description } : { id, title };
    }),
  };
}

// ---- One turn ----

export interface WebTurn {
  state: WebState;
  messages: WebMessage[];
  reply: WebReply;
  /** Bookings to insert now (empty while they wait for the visitor's details). */
  saves: WebSave[];
}

function toSaves(effects: readonly SaveEffect[], contact: Contact): WebSave[] {
  return effects.map((e) => ({ ...draftFromSave(e), answers: e.answers, contact, ...(e.payment ? { payment: webPayment(e.payment) } : {}) }));
}

/** A state sealed before the thank-you was held has no `node` or `thanks`: its thank-you is in the held messages. */
function webPayment(p: NonNullable<SaveEffect['payment']>): WebPaymentOffer {
  return {
    ...(p.visitType ? { visitType: p.visitType } : {}),
    node: p.node ?? '',
    thanks: toWebMessages(p.thanks ?? []),
  };
}

/**
 * After the turn's bookings are saved (consultation module, see CONSULTATION.md): an offer made carries its booking's
 * thank-you, shown once the visitor chooses how to pay; a payable save that got no offer (fees unusable, a repeat of a
 * booking just saved) shows its thank-you with the turn instead. The last offer wins, as there is one card.
 */
export function releaseThanks<O extends object>(
  messages: readonly WebMessage[],
  saved: readonly { save: WebSave; offer: O | null }[],
): { messages: WebMessage[]; offer: (O & { thanks: WebMessage[] }) | null } {
  const out = [...messages];
  let offer: (O & { thanks: WebMessage[] }) | null = null;
  for (const { save, offer: made } of saved) {
    if (!save.payment) continue;
    if (made) offer = { ...made, thanks: save.payment.thanks };
    else out.push(...save.payment.thanks);
  }
  return { messages: out, offer };
}

/** The text of a saving step's messages, for the booking page's done screen; none for an unknown step or no menu. */
export function thanksTexts(flow: WhatsappBotFlow | null, node: string | undefined): string[] {
  if (!flow || !node) return [];
  return toWebMessages(messagesOf(flow, node)).flatMap((m) => (m.type === 'text' ? [m.text] : []));
}

/**
 * One visitor turn. With no state and no input it starts the menu. With bookings held for the visitor's
 * details, `contact` releases them; any other input drops them and carries on (the visitor went back to the menu).
 * `contact` must already be valid (parseContact).
 */
export function webChatTurn(
  menu: WhatsappBotFlow,
  prev: WebState | null,
  input: BotInput | undefined,
  contact: Contact | undefined,
  now: Date,
): WebTurn {
  const flow = webFlow(menu);
  if (prev?.pending && contact) {
    const state: WebState = { node: prev.node, answers: prev.answers, updatedAt: now.getTime(), contact };
    return {
      state,
      messages: toWebMessages(prev.pending.outgoing),
      reply: replyFor(flow, state),
      saves: toSaves(prev.pending.saves, contact),
    };
  }

  const session: BotSession | null = prev
    ? { node: prev.node, answers: prev.answers, updatedAt: new Date(prev.updatedAt) }
    : null;
  const result = step(flow, session, input ?? {}, now);
  const known = prev?.contact;
  const base: WebState = {
    node: result.session.node,
    answers: result.session.answers,
    updatedAt: result.session.updatedAt.getTime(),
    ...(known ? { contact: known } : {}),
  };
  const saveEffects = result.effects.filter((e): e is SaveEffect => e.type === 'save');

  if (saveEffects.length && !known) {
    // Hold the booking and what follows it (the thank-you) until the visitor says who they are.
    const state: WebState = { ...base, pending: { saves: saveEffects, outgoing: result.outgoing } };
    return { state, messages: [], reply: { kind: 'contact' }, saves: [] };
  }
  return {
    state: base,
    messages: toWebMessages(result.outgoing),
    reply: replyFor(flow, base),
    saves: known ? toSaves(saveEffects, known) : [],
  };
}
