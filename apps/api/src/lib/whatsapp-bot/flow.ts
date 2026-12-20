/**
 * The WhatsApp bot's menu: a store's predefined questions, answers and booking path, kept as data
 * in the `settings` table under key `whatsapp_bot` (docs/plans/whatsapp-cloud-api.md, Phase 2).
 * Every store writes its own wording; the engine only validates and runs it (./runner).
 */
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { LIMITS, trimTo } from '../whatsapp-messages';

export const WHATSAPP_BOT_SETTINGS_KEY = 'whatsapp_bot';

/** Ids starting with this are the runner's own footer buttons (`__menu`, `__human`). */
export const RESERVED_ID_PREFIX = '__';

const text = z.string().trim().min(1);

const sendItem = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), body: text, previewUrl: z.boolean().optional() }),
  z.object({ type: z.literal('image'), link: z.string().url(), caption: z.string().optional() }),
  z.object({ type: z.literal('video'), link: z.string().url(), caption: z.string().optional() }),
]);

const option = z.object({
  id: text.max(LIMITS.rowId),
  title: text,
  description: z.string().optional(),
  next: text,
});

/**
 * `buttons` and `list` are WhatsApp's tap-to-choose messages. `text` sends `body` as a plain message (the store
 * writes the "A. … B. …" lines itself) and the customer types a letter, a number or an option's title.
 */
const prompt = z.object({
  kind: z.enum(['buttons', 'list', 'text']),
  body: text,
  header: z.string().optional(),
  button: z.string().optional(),
  options: z.array(option).min(1),
});

const dynamic = z.object({
  kind: z.literal('next_days'),
  count: z.number().int(),
  next: text,
  body: z.string().optional(),
  button: z.string().optional(),
});

/** Ceiling for one typed answer; a store may set a lower `maxLength`. Longer text is cut, not refused. */
export const MAX_TYPED_ANSWER = 2000;

/**
 * A node that waits for a typed reply (a question, an insurer's name, a policy number). The text is
 * kept under the node's answerKey; a `routes` keyword found in it sends the customer to another
 * node instead of `next` (for example "book" from a free-text question into the booking path).
 */
const input = z.object({
  body: text.max(LIMITS.textBody),
  next: text,
  maxLength: z.number().int().min(1).max(MAX_TYPED_ANSWER).optional(),
  routes: z.array(z.object({ keywords: z.array(text).min(1), next: text })).optional(),
});

const saveFields = z.object({
  preferredDate: text.optional(),
  location: text.optional(),
  topic: text.optional(),
  source: text.optional(),
});

/**
 * A booking that may be paid for (consultation module, see CONSULTATION.md): after it is saved, the chat offers
 * "Pay now" and "Pay at centre". `visitType` names the answer whose option id is the visit type (`new` /
 * `followup`); `skipIf` lists answers that make no offer (for example the online consultation centre).
 */
const savePayment = z.object({
  visitType: text.optional(),
  skipIf: z.record(text, z.array(text)).optional(),
});
export type SavePayment = z.infer<typeof savePayment>;

const action = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('save'),
    kind: z.enum(['appointment', 'enquiry', 'callback']),
    fields: saveFields,
    payment: savePayment.optional(),
  }),
  z.object({ type: z.literal('handoff') }),
]);

const node = z.object({
  send: z.array(sendItem).default([]),
  prompt: prompt.optional(),
  dynamic: dynamic.optional(),
  input: input.optional(),
  answerKey: text.optional(),
  footerButtons: z.array(z.enum(['menu', 'human'])).optional(),
  action: action.optional(),
  end: z.boolean().optional(),
  /**
   * Asked after the booking instead (consultation module): WhatsApp and the website chat go straight to the step its
   * options lead to, and ask it once the booking is confirmed. Its answer goes to the booking's source.
   */
  askAfterBooking: z.boolean().optional(),
  /** Not written in flow.json: `bookingFlow` (runner.ts) sets it on the save step an after-booking question leads to. */
  askAfter: z.string().optional(),
});

export const whatsappBotFlowSchema = z
  .object({
    version: z.literal(1),
    start: text,
    resetKeywords: z.array(text),
    idleResetMinutes: z.number().int().min(1),
    fallbackText: text,
    confirmation: z.object({
      text,
      template: z.object({ name: text, language: text }).optional(),
    }),
    handoff: z
      .object({
        text,
        ctaUrl: z.object({ displayText: text, url: z.string().url() }).optional(),
      })
      .optional(),
    nodes: z.record(text, node),
  })
  .superRefine((flow, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    const exists = (name: string) => Object.hasOwn(flow.nodes, name);

    if (!exists(flow.start)) issue(['start'], `start node "${flow.start}" does not exist`);

    const answerKeys = new Set(Object.values(flow.nodes).flatMap((n) => (n.answerKey ? [n.answerKey] : [])));

    for (const [name, n] of Object.entries(flow.nodes)) {
      const at = (...rest: (string | number)[]) => ['nodes', name, ...rest];
      const waits = [n.prompt, n.dynamic, n.input].filter(Boolean).length;
      if (waits > 1) issue(at(), 'a node waits on one of a prompt, a dynamic list or a typed input, not more');
      if ((n.prompt || n.dynamic || n.input) && n.footerButtons?.length) {
        issue(at('footerButtons'), 'footer buttons go on answer nodes, not on nodes that ask a question');
      }

      if (n.prompt) {
        const { kind, options } = n.prompt;
        // A text prompt is answered by letter (A to J) or number, so it is held to the list limit too.
        const max = kind === 'buttons' ? LIMITS.maxButtons : LIMITS.maxRows;
        if (options.length > max) issue(at('prompt', 'options'), `a ${kind} prompt allows at most ${max} options`);
        const ids = new Set<string>();
        const titles = new Set<string>();
        options.forEach((o, i) => {
          if (ids.has(o.id)) issue(at('prompt', 'options', i, 'id'), `duplicate option id "${o.id}"`);
          ids.add(o.id);
          if (o.id.startsWith(RESERVED_ID_PREFIX)) {
            issue(at('prompt', 'options', i, 'id'), `option ids may not start with "${RESERVED_ID_PREFIX}"`);
          }
          if (kind === 'buttons') {
            // Meta refuses two buttons with the same (trimmed) title.
            const title = trimTo(o.title, LIMITS.buttonTitle);
            if (titles.has(title)) issue(at('prompt', 'options', i, 'title'), `duplicate button title "${title}"`);
            titles.add(title);
          }
          if (!exists(o.next)) issue(at('prompt', 'options', i, 'next'), `next node "${o.next}" does not exist`);
        });
      }

      if (n.dynamic) {
        const { count, next } = n.dynamic;
        if (count < 1 || count > LIMITS.maxRows) {
          issue(at('dynamic', 'count'), `count must be between 1 and ${LIMITS.maxRows}`);
        }
        if (!exists(next)) issue(at('dynamic', 'next'), `next node "${next}" does not exist`);
      }

      if (n.input) {
        // Without an answerKey the typed text would be thrown away.
        if (!n.answerKey) issue(at('answerKey'), 'a typed input needs an answerKey to keep the text under');
        if (n.end) issue(at('end'), 'an end node cannot wait for a typed answer');
        if (!exists(n.input.next)) issue(at('input', 'next'), `next node "${n.input.next}" does not exist`);
        n.input.routes?.forEach((r, i) => {
          if (!exists(r.next)) issue(at('input', 'routes', i, 'next'), `next node "${r.next}" does not exist`);
        });
      }

      if (n.askAfterBooking) {
        const nexts = new Set(n.prompt?.options.map((o) => o.next));
        if (!n.prompt) issue(at('askAfterBooking'), 'only a question with options can be asked after the booking');
        else if (nexts.size !== 1) issue(at('askAfterBooking'), 'every option of an after-booking question must lead to the same next step');
        if (name === flow.start) issue(at('askAfterBooking'), 'the start node cannot be asked after the booking');
      }

      if (n.footerButtons?.includes('human') && !flow.handoff) {
        issue(at('footerButtons'), 'a "human" footer button needs a top-level handoff block');
      }
      if (n.action?.type === 'handoff' && !flow.handoff) {
        issue(at('action'), 'a handoff action needs a top-level handoff block');
      }
      // The start node is entered on every reset, so an action there would save a booking or hand
      // the chat to a person each time someone types "hi".
      if (name === flow.start && n.action) {
        issue(at('action'), 'the start node may not have an action');
      }

      if (n.action?.type === 'save') {
        for (const [field, key] of Object.entries(n.action.fields)) {
          if (key && !answerKeys.has(key)) {
            issue(at('action', 'fields', field), `no node sets answerKey "${key}"`);
          }
        }
        const payment = n.action.payment;
        if (payment?.visitType && !answerKeys.has(payment.visitType)) {
          issue(at('action', 'payment', 'visitType'), `no node sets answerKey "${payment.visitType}"`);
        }
        for (const key of Object.keys(payment?.skipIf ?? {})) {
          if (!answerKeys.has(key)) issue(at('action', 'payment', 'skipIf', key), `no node sets answerKey "${key}"`);
        }
      }
    }
  });

export type WhatsappBotFlow = z.infer<typeof whatsappBotFlowSchema>;
export type FlowNode = WhatsappBotFlow['nodes'][string];
export type FlowOption = NonNullable<FlowNode['prompt']>['options'][number];

/** Validate a stored flow. The error names the first problem, with its path. */
export function parseWhatsappBotFlow(raw: unknown): { ok: true; flow: WhatsappBotFlow } | { ok: false; error: string } {
  const parsed = whatsappBotFlowSchema.safeParse(raw);
  if (parsed.success) return { ok: true, flow: parsed.data };
  const first = parsed.error.issues[0];
  const where = first?.path.length ? `${first.path.join('.')}: ` : '';
  return { ok: false, error: `${where}${first?.message ?? 'invalid flow'}` };
}

// ---- Loader (30 s cache, like feature flags) ----

const CACHE_TTL_MS = 30_000;
let cache: { at: number; value: WhatsappBotFlow | null } | null = null;

export function clearWhatsappBotFlowCache(): void {
  cache = null;
}

/** Reads the stored flow's raw value: `undefined` when there is no row (or no database). Throws on a database error. */
export type StoredFlowReader = () => Promise<unknown>;

const readStoredFlow: StoredFlowReader = async () => {
  if (!db) return undefined;
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, WHATSAPP_BOT_SETTINGS_KEY))
    .limit(1);
  return row ? row.value : undefined;
};

/**
 * The stored flow, or null when there is none or it is invalid (both cached). A database error
 * throws and is not cached, so the inbound processor leaves the message for a retry instead of
 * marking it handled with no reply.
 */
export async function loadWhatsappBotFlowOrThrow(
  log: { warn: (msg: string) => void } = console,
  read: StoredFlowReader = readStoredFlow,
): Promise<WhatsappBotFlow | null> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  const raw = await read();
  let value: WhatsappBotFlow | null = null;
  if (raw !== undefined) {
    const parsed = parseWhatsappBotFlow(raw);
    if (parsed.ok) value = parsed.flow;
    else log.warn(`whatsapp bot: stored flow is invalid, bot replies are off (${parsed.error})`);
  }
  cache = { at: Date.now(), value };
  return value;
}

/**
 * The stored flow, or null when there is none, it is invalid, or the database can't be read.
 * Never throws: for callers where a bad menu must not break other handling.
 */
export async function loadWhatsappBotFlow(
  log: { warn: (msg: string) => void } = console,
  read: StoredFlowReader = readStoredFlow,
): Promise<WhatsappBotFlow | null> {
  try {
    return await loadWhatsappBotFlowOrThrow(log, read);
  } catch (err) {
    // Not cached, so the next call tries the database again.
    log.warn(`whatsapp bot: could not load the flow (${err instanceof Error ? err.message : String(err)})`);
    return null;
  }
}
