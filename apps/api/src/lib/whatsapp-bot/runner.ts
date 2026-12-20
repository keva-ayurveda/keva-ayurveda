/**
 * Runs a store's WhatsApp menu (./flow) one customer message at a time.
 *
 * Pure on purpose: no database, no network, no clock (`now` is passed in). The caller loads the
 * session, calls `step`, then sends `outgoing` in order and applies `effects` (save a booking,
 * hand the chat to a person). Opt-out words (STOP...) are handled by the webhook before this.
 */
import {
  buildButtons,
  buildCtaUrl,
  buildImage,
  buildList,
  buildText,
  buildVideo,
  type WhatsAppMessageBody,
} from '../whatsapp-messages';
import { MAX_TYPED_ANSWER, type FlowNode, type SavePayment, type WhatsappBotFlow } from './flow';
import { TYPED_ID } from './inbound';

export { TYPED_ID };

export interface Answer {
  id: string;
  title: string;
}
export interface BotSession {
  node: string;
  answers: Record<string, Answer>;
  updatedAt: Date;
}
export interface BotInput {
  text?: string;
  replyId?: string;
}
export interface SaveFields {
  preferredDate?: string;
  location?: string;
  topic?: string;
  source?: string;
}
/** On a save that may be paid for (consultation module, see CONSULTATION.md). */
export interface SavePaymentOffer {
  /** The visit type answer's option id, when the flow names one. */
  visitType?: string;
  /** The step that saved the booking, stored with it so its messages can follow a later confirmation. */
  node: string;
  /** That step's own messages (the thank-you), held out of `outgoing` until the customer chooses how to pay. */
  thanks: WhatsAppMessageBody[];
}
export type Effect =
  | {
      type: 'save';
      kind: 'appointment' | 'enquiry' | 'callback';
      fields: SaveFields;
      answers: Record<string, Answer>;
      payment?: SavePaymentOffer;
      /** A question to ask once the booking is confirmed (`askAfterBooking`): its node name. */
      ask?: string;
    }
  | { type: 'handoff' };
export interface StepResult {
  session: BotSession;
  outgoing: WhatsAppMessageBody[];
  effects: Effect[];
}

/** Reply ids of the footer buttons the runner adds to answer nodes. */
export const MENU_ID = '__menu';
export const HUMAN_ID = '__human';

// Generic labels for the runner's own controls; every other word comes from the store's flow.
const FOOTER_BODY = 'Anything else?';
const FOOTER_TITLES = { menu: 'Back to menu', human: 'Talk to us' } as const;
const DEFAULT_LIST_BUTTON = 'Choose';
const DEFAULT_DATE_BODY = 'Pick a date';

// ---- Dates (Asia/Kolkata, UTC+05:30, no daylight saving) ----

const IST_OFFSET_MS = 330 * 60_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The `count` calendar days after today in India: id `YYYY-MM-DD`, title like "Mon, 07 Dec". */
export function nextDays(now: Date, count: number): Answer[] {
  const ist = new Date(now.getTime() + IST_OFFSET_MS); // its UTC fields read as the IST wall clock
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + i + 1));
    const day = String(d.getUTCDate()).padStart(2, '0');
    return {
      id: d.toISOString().slice(0, 10),
      title: `${WEEKDAYS[d.getUTCDay()]}, ${day} ${MONTHS[d.getUTCMonth()]}`,
    };
  });
}

// ---- What a node shows, and what it accepts ----

type Go = { node: string } | 'menu' | 'human';
export interface Choice extends Answer {
  go: Go;
}

/** The answers a node is waiting for, or null when it waits for nothing. Also used by the website chat (./web). */
export function choicesOf(node: FlowNode, shownAt: Date): Choice[] | null {
  if (node.prompt) return node.prompt.options.map((o) => ({ id: o.id, title: o.title, go: { node: o.next } }));
  if (node.dynamic) {
    const next = node.dynamic.next;
    return nextDays(shownAt, node.dynamic.count).map((d) => ({ ...d, go: { node: next } }));
  }
  if (node.footerButtons?.length) {
    return node.footerButtons.map((f) => ({ id: f === 'menu' ? MENU_ID : HUMAN_ID, title: FOOTER_TITLES[f], go: f }));
  }
  return null;
}

/** The message that asks a node's question, or null when it asks none. */
function questionOf(node: FlowNode, now: Date): WhatsAppMessageBody | null {
  if (node.input) return buildText(node.input.body, { previewUrl: false });
  const choices = choicesOf(node, now);
  if (!choices) return null;
  const rows = choices.map(({ id, title }) => ({ id, title }));
  if (node.prompt) {
    const { kind, body, header, button } = node.prompt;
    if (kind === 'text') return buildText(body, { previewUrl: false });
    if (kind === 'buttons') {
      return buildButtons({ body, ...(header ? { header: { type: 'text', text: header } } : {}), buttons: rows });
    }
    const described = node.prompt.options.map((o, i) => ({ ...rows[i]!, ...(o.description ? { description: o.description } : {}) }));
    return buildList({ header, body, button: button || DEFAULT_LIST_BUTTON, sections: [{ rows: described }] });
  }
  if (node.dynamic) {
    return buildList({
      body: node.dynamic.body || DEFAULT_DATE_BODY,
      button: node.dynamic.button || DEFAULT_LIST_BUTTON,
      sections: [{ rows }],
    });
  }
  return buildButtons({ body: FOOTER_BODY, buttons: rows });
}

/** "2", "2.", "2)", "2️⃣", "🔟", or a letter "B" / "b)" as a 1-based position. */
function positionOf(text: string): number | null {
  if (text === '\u{1F51F}') return 10;
  const m = /^(\d{1,2})\s*[.)]?$/.exec(text) ?? /^(\d)️?⃣$/.exec(text);
  if (m) return Number(m[1]);
  // Menus written as "A. …  B. …" (titles shorter than 2 characters never match by prefix).
  const letter = /^([a-j])\s*[.)]?$/i.exec(text);
  return letter ? letter[1]!.toLowerCase().charCodeAt(0) - 96 : null;
}

/** Lower-case words separated by single spaces, padded, so a phrase matches on word boundaries only. */
function words(text: string): string {
  return ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/** The node a typed answer goes to: the first route with a keyword in the text, else `next`. */
function typedNext(input: NonNullable<FlowNode['input']>, text: string): string {
  const said = words(text);
  const route = input.routes?.find((r) => r.keywords.some((k) => words(k).trim() && said.includes(words(k))));
  return route?.next ?? input.next;
}

/** Reply id, then typed number or keycap, then an exact or unique title prefix (2+ characters). */
function match(choices: Choice[], input: BotInput): Choice | null {
  if (input.replyId) {
    const hit = choices.find((c) => c.id === input.replyId);
    if (hit) return hit;
  }
  const text = input.text?.trim() ?? '';
  if (!text) return null;
  const pos = positionOf(text);
  if (pos !== null) return choices[pos - 1] ?? null;
  const lower = text.toLowerCase();
  const exact = choices.find((c) => c.title.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.length < 2) return null;
  const prefixed = choices.filter((c) => c.title.toLowerCase().startsWith(lower));
  return prefixed.length === 1 ? prefixed[0]! : null;
}

// ---- Moving through the flow ----

type Out = Pick<StepResult, 'outgoing' | 'effects'>;

const bookingFlows = new WeakMap<WhatsappBotFlow, WhatsappBotFlow>();

/**
 * The menu as both channels run it (consultation module): every way into an `askAfterBooking` question leads to the
 * step after it instead, and that step (the save) names the question in `askAfter`, to ask once the booking is
 * confirmed. The question itself stays, so a chat already on it can still answer it. Worked out once per menu.
 */
export function bookingFlow(flow: WhatsappBotFlow): WhatsappBotFlow {
  const cached = bookingFlows.get(flow);
  if (cached) return cached;
  const past = (name: string): string => {
    const seen = new Set<string>();
    let at = name;
    while (flow.nodes[at]?.askAfterBooking && !seen.has(at)) {
      seen.add(at);
      at = flow.nodes[at]!.prompt?.options[0]?.next ?? at;
    }
    return at;
  };
  const askAfter = new Map<string, string>();
  for (const [name, n] of Object.entries(flow.nodes)) {
    const next = n.askAfterBooking ? n.prompt?.options[0]?.next : undefined;
    if (next && flow.nodes[next]?.action?.type === 'save') askAfter.set(next, name);
  }
  const nodes = Object.fromEntries(
    Object.entries(flow.nodes).map(([name, n]) => [
      name,
      {
        ...n,
        ...(askAfter.has(name) ? { askAfter: askAfter.get(name) } : {}),
        ...(n.prompt ? { prompt: { ...n.prompt, options: n.prompt.options.map((o) => ({ ...o, next: past(o.next) })) } } : {}),
        ...(n.dynamic ? { dynamic: { ...n.dynamic, next: past(n.dynamic.next) } } : {}),
        ...(n.input
          ? {
              input: {
                ...n.input,
                next: past(n.input.next),
                ...(n.input.routes ? { routes: n.input.routes.map((rt) => ({ ...rt, next: past(rt.next) })) } : {}),
              },
            }
          : {}),
      },
    ]),
  );
  const run: WhatsappBotFlow = { ...flow, start: past(flow.start), nodes };
  bookingFlows.set(flow, run);
  return run;
}

/** A step's own messages, as entering it sends them; none for a step the menu does not have. */
export function messagesOf(flow: WhatsappBotFlow, name: string): WhatsAppMessageBody[] {
  return flow.nodes[name]?.send.map(sendOf) ?? [];
}

function sendOf(item: FlowNode['send'][number]): WhatsAppMessageBody {
  switch (item.type) {
    case 'text':
      return buildText(item.body, { previewUrl: item.previewUrl });
    case 'image':
      return buildImage(item);
    case 'video':
      return buildVideo(item);
  }
}

/** A save action's fields are answerKey names: the date keeps its ISO id, the rest their titles. */
function resolveFields(fields: SaveFields, answers: Record<string, Answer>): SaveFields {
  const out: SaveFields = {};
  for (const [field, key] of Object.entries(fields) as [keyof SaveFields, string | undefined][]) {
    const answer = key ? answers[key] : undefined;
    if (answer) out[field] = field === 'preferredDate' ? answer.id : answer.title;
  }
  return out;
}

/**
 * The payment offer a save carries (consultation module, see CONSULTATION.md): none without a `payment` block, or
 * when an answer's option id is listed in `skipIf`; otherwise the visit type answer's id, when there is one.
 */
export function paymentOfSave(
  config: SavePayment | undefined,
  answers: Record<string, Answer>,
): Pick<SavePaymentOffer, 'visitType'> | undefined {
  if (!config) return undefined;
  for (const [key, ids] of Object.entries(config.skipIf ?? {})) {
    const id = answers[key]?.id;
    if (id !== undefined && ids.includes(id)) return undefined;
  }
  const visitType = config.visitType ? answers[config.visitType]?.id : undefined;
  return visitType ? { visitType } : {};
}

function handoff(flow: WhatsappBotFlow, out: Out): void {
  out.effects.push({ type: 'handoff' });
  const h = flow.handoff;
  if (!h) return;
  out.outgoing.push(
    h.ctaUrl ? buildCtaUrl({ body: h.text, displayText: h.ctaUrl.displayText, url: h.ctaUrl.url }) : buildText(h.text),
  );
}

/**
 * Show a node: its messages, its action, then its question (or footer buttons). A save the customer may pay for
 * holds the node's messages in its effect instead: they thank the customer once the booking is confirmed.
 */
function enter(flow: WhatsappBotFlow, name: string, answers: Record<string, Answer>, now: Date, out: Out): BotSession {
  const node = flow.nodes[name]!;
  const offer = node.action?.type === 'save' ? paymentOfSave(node.action.payment, answers) : undefined;
  const messages = messagesOf(flow, name);
  if (!offer) out.outgoing.push(...messages);
  if (node.action?.type === 'save') {
    const { kind, fields } = node.action;
    out.effects.push({
      type: 'save',
      kind,
      fields: resolveFields(fields, answers),
      answers: { ...answers },
      ...(offer ? { payment: { ...offer, node: name, thanks: messages } } : {}),
      ...(node.askAfter ? { ask: node.askAfter } : {}),
    });
  } else if (node.action?.type === 'handoff') {
    handoff(flow, out);
  }
  const question = questionOf(node, now);
  if (question) out.outgoing.push(question);
  return { node: name, answers, updatedAt: now };
}

export function step(menu: WhatsappBotFlow, session: BotSession | null, input: BotInput, now: Date): StepResult {
  const flow = bookingFlow(menu);
  const out: Out = { outgoing: [], effects: [] };
  const done = (s: BotSession): StepResult => ({ session: s, ...out });
  const restart = () => done(enter(flow, flow.start, {}, now, out));

  const text = input.text?.trim().toLowerCase() ?? '';
  const isReset = !!text && flow.resetKeywords.some((k) => k.trim().toLowerCase() === text);
  const current = session && Object.hasOwn(flow.nodes, session.node) ? flow.nodes[session.node] : undefined;
  if (!session || !current || isReset) return restart();
  if (now.getTime() - session.updatedAt.getTime() > flow.idleResetMinutes * 60_000) return restart();

  // Footer buttons from any earlier answer stay usable.
  if (input.replyId === MENU_ID) return restart();
  if (input.replyId === HUMAN_ID && flow.handoff) {
    handoff(flow, out);
    return done({ node: flow.start, answers: {}, updatedAt: now });
  }

  // A typed answer: any non-empty text is accepted. A tap or a photo gets the fallback and the question again.
  if (current.input && current.answerKey) {
    const typed = input.text?.trim() ?? '';
    if (!typed) {
      out.outgoing.push(buildText(flow.fallbackText));
      out.outgoing.push(questionOf(current, now)!);
      return done({ ...session, updatedAt: now });
    }
    const max = current.input.maxLength ?? MAX_TYPED_ANSWER;
    const answers = { ...session.answers, [current.answerKey]: { id: TYPED_ID, title: Array.from(typed).slice(0, max).join('') } };
    return done(enter(flow, typedNext(current.input, typed), answers, now, out));
  }

  // A node that asks nothing (an end or a plain answer) starts the menu again on the next message.
  const choices = current.end ? null : choicesOf(current, session.updatedAt);
  if (!choices) return restart();

  const choice = match(choices, input);
  if (!choice) {
    out.outgoing.push(buildText(flow.fallbackText));
    const question = questionOf(current, now);
    if (question) out.outgoing.push(question);
    return done({ ...session, updatedAt: now });
  }
  if (choice.go === 'menu') return restart();
  if (choice.go === 'human') {
    handoff(flow, out);
    return done({ node: flow.start, answers: {}, updatedAt: now });
  }
  const answers = current.answerKey
    ? { ...session.answers, [current.answerKey]: { id: choice.id, title: choice.title } }
    : session.answers;
  return done(enter(flow, choice.go.node, answers, now, out));
}
