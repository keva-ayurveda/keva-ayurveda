import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  callbackAnswers,
  contactFor,
  draftFromSave,
  isDuplicateSave,
  maskId,
  safeError,
  sessionKeyOf,
  toRunnerInput,
  type AppointmentDraft,
  type InboundMessage,
} from './lib/whatsapp-bot/inbound';
import { pickNextOutboxRow, recipientOf, OUTBOX_DELIVERY_WAIT_MS, OUTBOX_SEND_TIMEOUT_MS } from './lib/whatsapp-bot/outbox';
import { INBOUND_RETRY_AFTER_MS } from './lib/whatsapp-bot/process';
import {
  clearWhatsappBotFlowCache,
  loadWhatsappBotFlow,
  loadWhatsappBotFlowOrThrow,
  parseWhatsappBotFlow,
  type WhatsappBotFlow,
} from './lib/whatsapp-bot/flow';
import { step } from './lib/whatsapp-bot/runner';

/** Pure parts of the WhatsApp bot's inbound path: input mapping, outbox order, booking dedupe. */

const NOW = new Date('2026-12-06T06:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);

// ---- Which outbox row goes next ----

test('outbox: the lowest queued seq goes when nothing awaits delivery', () => {
  const rows = [
    { id: 'c', seq: 3, status: 'queued', sentAt: null },
    { id: 'b', seq: 2, status: 'queued', sentAt: null },
    { id: 'a', seq: 1, status: 'delivered', sentAt: ago(60_000) },
  ];
  assert.equal(pickNextOutboxRow(rows, NOW)?.id, 'b');
});

test('outbox: a row sent less than 8 s ago blocks the next one', () => {
  const rows = [
    { id: 'a', seq: 1, status: 'sent', sentAt: ago(2_000) },
    { id: 'b', seq: 2, status: 'queued', sentAt: null },
  ];
  assert.equal(pickNextOutboxRow(rows, NOW), null);
});

test('outbox: a row sent 8 s or more ago without a receipt counts as delivered', () => {
  const rows = [
    { id: 'a', seq: 1, status: 'sent', sentAt: ago(OUTBOX_DELIVERY_WAIT_MS) },
    { id: 'b', seq: 2, status: 'queued', sentAt: null },
  ];
  assert.equal(pickNextOutboxRow(rows, NOW)?.id, 'b');
});

test('outbox: failed rows are skipped, and nothing queued means nothing to send', () => {
  assert.equal(
    pickNextOutboxRow(
      [
        { id: 'a', seq: 1, status: 'failed', sentAt: ago(1_000) },
        { id: 'b', seq: 2, status: 'queued', sentAt: null },
      ],
      NOW,
    )?.id,
    'b',
  );
  assert.equal(pickNextOutboxRow([{ id: 'a', seq: 1, status: 'delivered', sentAt: ago(1_000) }], NOW), null);
  assert.equal(pickNextOutboxRow([], NOW), null);
});

test('outbox: a phone-keyed session never sends its key as a BSUID recipient', () => {
  assert.deepEqual(recipientOf({ userId: '919800000001', userIdKind: 'phone', phone: null }), {
    phone: '919800000001',
  });
  assert.deepEqual(recipientOf({ userId: 'IN.abc123', userIdKind: 'bsuid', phone: null }), {
    phone: null,
    userId: 'IN.abc123',
  });
});

// ---- Inbound message → runner input ----

test('input: a reply-button tap passes its id, never its title as text', () => {
  const m: InboundMessage = {
    type: 'interactive',
    interactive: { type: 'button_reply', button_reply: { id: 'book', title: 'Book a visit' } },
  };
  assert.deepEqual(toRunnerInput(m), { kind: 'step', input: { replyId: 'book' } });
});

test('input: a list-row tap passes its id', () => {
  const m: InboundMessage = {
    type: 'interactive',
    interactive: { type: 'list_reply', list_reply: { id: '2026-12-08', title: 'Tue, 08 Dec' } },
  };
  assert.deepEqual(toRunnerInput(m), { kind: 'step', input: { replyId: '2026-12-08' } });
});

test('input: typed text passes as text', () => {
  assert.deepEqual(toRunnerInput({ type: 'text', text: { body: 'Timings' } }), {
    kind: 'step',
    input: { text: 'Timings' },
  });
});

test('input: a template quick-reply tap (not taken by COD) resets to the start', () => {
  const m: InboundMessage = { type: 'button', button: { text: 'Need help?', payload: 'Need help?' }, context: { id: 'wamid.X' } };
  assert.deepEqual(toRunnerInput(m), { kind: 'reset' });
});

test('input: reactions are ignored; a photo steps with no input (fallback + same question)', () => {
  assert.deepEqual(toRunnerInput({ type: 'reaction' }), { kind: 'ignore' });
  assert.deepEqual(toRunnerInput({ type: 'image' }), { kind: 'step', input: {} });
});

test('input: a keycap typed as text picks that option in the runner', () => {
  const parsed = parseWhatsappBotFlow({
    version: 1,
    start: 'main',
    resetKeywords: ['menu'],
    idleResetMinutes: 30,
    fallbackText: 'Please pick one of the options.',
    confirmation: { text: 'Confirmed for {when}' },
    nodes: {
      main: {
        send: [],
        prompt: {
          kind: 'buttons',
          body: 'How can we help?',
          options: [
            { id: 'a', title: 'First', next: 'first' },
            { id: 'b', title: 'Second', next: 'second' },
          ],
        },
      },
      first: { send: [{ type: 'text', body: 'One' }], end: true },
      second: { send: [{ type: 'text', body: 'Two' }], end: true },
    },
  });
  assert.ok(parsed.ok);
  const flow: WhatsappBotFlow = parsed.flow;
  const mapped = toRunnerInput({ type: 'text', text: { body: '2️⃣' } });
  assert.equal(mapped.kind, 'step');
  if (mapped.kind !== 'step') return;
  const r = step(flow, { node: 'main', answers: {}, updatedAt: NOW }, mapped.input, NOW);
  assert.equal(r.session.node, 'second');
});

test('session key: the BSUID, falling back to the phone only when there is none', () => {
  assert.deepEqual(sessionKeyOf({ from: '919800000001', from_user_id: 'IN.abc' }), { userId: 'IN.abc', kind: 'bsuid' });
  assert.deepEqual(sessionKeyOf({ from: '919800000001' }), { userId: '919800000001', kind: 'phone' });
  assert.equal(sessionKeyOf({}), null);
});

test('contact: matched by BSUID or phone, else the only one', () => {
  const contacts = [
    { user_id: 'IN.a', profile: { name: 'A' } },
    { wa_id: '919800000002', profile: { name: 'B' } },
  ];
  assert.equal(contactFor({ from_user_id: 'IN.a' }, contacts)?.profile?.name, 'A');
  assert.equal(contactFor({ from: '919800000002' }, contacts)?.profile?.name, 'B');
  assert.equal(contactFor({ from: '919800000009' }, contacts), undefined);
  assert.equal(contactFor({ from: '919800000009' }, [{ profile: { name: 'Solo' } }])?.profile?.name, 'Solo');
});

// ---- Booking dedupe ----

const draft: AppointmentDraft = {
  kind: 'appointment',
  preferredDate: '2026-12-08',
  location: 'North branch',
  topic: 'Skin',
  heardFrom: 'Instagram',
};

test('dedupe: an identical booking within 10 minutes is a repeat', () => {
  assert.equal(isDuplicateSave(draft, [{ ...draft, createdAt: ago(9 * 60_000) }], NOW), true);
});

test('dedupe: older than 10 minutes, or any field different, is a new booking', () => {
  assert.equal(isDuplicateSave(draft, [{ ...draft, createdAt: ago(11 * 60_000) }], NOW), false);
  assert.equal(isDuplicateSave(draft, [{ ...draft, preferredDate: '2026-12-09', createdAt: ago(60_000) }], NOW), false);
  assert.equal(isDuplicateSave(draft, [{ ...draft, kind: 'enquiry', createdAt: ago(60_000) }], NOW), false);
  assert.equal(isDuplicateSave(draft, [{ ...draft, topic: null, createdAt: ago(60_000) }], NOW), false);
  assert.equal(isDuplicateSave(draft, [], NOW), false);
});

test('a save effect maps to appointment columns; a non-ISO date is dropped', () => {
  const answers = {};
  assert.deepEqual(
    draftFromSave({
      type: 'save',
      kind: 'appointment',
      fields: { preferredDate: '2026-12-08', location: 'North branch', topic: 'Skin', source: 'Instagram' },
      answers,
    }),
    draft,
  );
  assert.equal(
    draftFromSave({ type: 'save', kind: 'enquiry', fields: { preferredDate: 'Tue, 08 Dec' }, answers }).preferredDate,
    null,
  );
});

// ---- Logging ----

test('logs carry masked ids and error codes, never message text', () => {
  assert.equal(maskId('IN.abcdef123456'), '…3456');
  assert.equal(maskId(undefined), '-');
  assert.equal(safeError(Object.assign(new Error('value "my private text" is invalid'), { code: '22P02' })), 'Error:22P02');
  assert.equal(safeError(new Error('the customer wrote something')), 'Error');
  assert.equal(safeError(new Error('whatsapp_not_configured')), 'Error:whatsapp_not_configured');
});

test('outbox: a send under the session lock is bounded well inside the inbound claim window', () => {
  // sendNextOutbox holds the session row lock while it calls Meta; processInbound waits on that lock.
  // If a send could outlast the claim window, the retry job would re-claim a message still running.
  assert.ok(OUTBOX_SEND_TIMEOUT_MS > 0);
  assert.ok(OUTBOX_SEND_TIMEOUT_MS * 2 < INBOUND_RETRY_AFTER_MS);
});

// ---- Loading the flow ----

const quietLog = { warn: () => {} };
const MINIMAL_FLOW = {
  version: 1,
  start: 'main',
  resetKeywords: ['menu'],
  idleResetMinutes: 30,
  fallbackText: 'Please pick one of the options.',
  confirmation: { text: 'Confirmed' },
  nodes: { main: { send: [{ type: 'text', body: 'Hi' }], end: true } },
};

test('flow loader: a database error throws for the processor (retry), and is not cached', async () => {
  clearWhatsappBotFlowCache();
  const boom = async () => {
    throw new Error('connection reset');
  };
  await assert.rejects(loadWhatsappBotFlowOrThrow(quietLog, boom));
  // The never-throw loader still turns it into null.
  assert.equal(await loadWhatsappBotFlow(quietLog, boom), null);
  // Nothing was cached: the next read reaches the database and gets the flow.
  const flow = await loadWhatsappBotFlowOrThrow(quietLog, async () => MINIMAL_FLOW);
  assert.equal(flow?.start, 'main');
  clearWhatsappBotFlowCache();
});

test('flow loader: no stored flow, or an invalid one, is null (marked processed, no retry)', async () => {
  clearWhatsappBotFlowCache();
  assert.equal(await loadWhatsappBotFlowOrThrow(quietLog, async () => undefined), null);
  clearWhatsappBotFlowCache();
  assert.equal(await loadWhatsappBotFlowOrThrow(quietLog, async () => ({ version: 2 })), null);
  clearWhatsappBotFlowCache();
});

// ---- Call-back answers on a hand-off ----

test('handoff: a hand-off node reached by answering keeps that answer on the call-back', () => {
  const parsed = parseWhatsappBotFlow({
    ...MINIMAL_FLOW,
    handoff: { text: 'A person will reply soon.' },
    nodes: {
      main: {
        prompt: {
          kind: 'buttons',
          body: 'What about?',
          options: [{ id: 'skin', title: 'Skin', next: 'talk' }],
        },
        answerKey: 'concern',
      },
      talk: { send: [], action: { type: 'handoff' }, end: true },
    },
  });
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.error);
  const before = { node: 'main', answers: { earlier: { id: 'x', title: 'X' } }, updatedAt: NOW };
  const r = step(parsed.flow, before, { replyId: 'skin' }, NOW);
  assert.ok(r.effects.some((e) => e.type === 'handoff'));
  assert.deepEqual(callbackAnswers(before.answers, r.session.answers), {
    earlier: { id: 'x', title: 'X' },
    concern: { id: 'skin', title: 'Skin' },
  });
});

test('handoff: a "human" tap clears the session, so the call-back keeps the answers from before', () => {
  const before = { concern: { id: 'skin', title: 'Skin' } };
  assert.deepEqual(callbackAnswers(before, {}), before);
  assert.deepEqual(callbackAnswers(undefined, undefined), {});
});

test('isDuplicateSave: enquiries that differ only in typed text are both kept', () => {
  const enquiry = { kind: 'enquiry' as const, preferredDate: null, location: null, topic: null, heardFrom: null };
  const asked = (title: string) => ({ question: { id: 'typed', title } });
  const recent = [{ ...enquiry, createdAt: ago(60_000), answers: asked('Do you do physio?') }];
  assert.equal(isDuplicateSave(enquiry, recent, NOW, undefined, asked('Do you do physio?')), true);
  assert.equal(isDuplicateSave(enquiry, recent, NOW, undefined, asked('What are your timings?')), false);
});
