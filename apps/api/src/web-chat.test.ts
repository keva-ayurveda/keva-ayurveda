import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWhatsappBotFlow, type WhatsappBotFlow } from './lib/whatsapp-bot/flow';
import { draftFromSave } from './lib/whatsapp-bot/inbound';
import { MENU_ID, nextDays, step, type BotInput, type BotSession, type Effect } from './lib/whatsapp-bot/runner';
import {
  openState,
  parseContact,
  sealState,
  toWebMessages,
  webChatTurn,
  type Contact,
  type WebState,
} from './lib/whatsapp-bot/web';
import { buildCtaUrl, buildImage, buildVideo } from './lib/whatsapp-messages';

/** The website chat runs Keva's real WhatsApp menu (brand/whatsapp/flow.json) through lib/whatsapp-bot/web.ts. */

const parsed = parseWhatsappBotFlow(
  JSON.parse(readFileSync(new URL('../../../brand/whatsapp/flow.json', import.meta.url), 'utf8')),
);
if (!parsed.ok) throw new Error(parsed.error);
const flow: WhatsappBotFlow = parsed.flow;

const NOW = new Date('2026-12-14T06:00:00Z');
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const CONTACT: Contact = { name: 'Asha Rao', phone: '919876543210' };
const firstDay = nextDays(NOW, 5)[0]!.id;

/** Taps for a consultation at Nagarbhavi: main → Consultation → New → Back pain → Nagarbhavi → first day → Google. */
const CONSULT_TAPS: BotInput[] = [
  { replyId: 'consult' },
  { replyId: 'new' },
  { replyId: 'spine' },
  { replyId: 'nagarbhavi' },
  { replyId: firstDay },
  { replyId: 'google' },
];

/** Play taps through the WhatsApp runner directly, as the webhook does; returns the save effects. */
function whatsappSaves(taps: BotInput[]): Extract<Effect, { type: 'save' }>[] {
  let session: BotSession | null = step(flow, null, {}, NOW).session;
  const saves: Extract<Effect, { type: 'save' }>[] = [];
  taps.forEach((tap, i) => {
    const r = step(flow, session, tap, later(i + 1));
    session = r.session;
    for (const e of r.effects) if (e.type === 'save') saves.push(e);
  });
  return saves;
}

/** Play taps through the website chat; returns the last turn. */
function webPlay(taps: BotInput[], start: WebState | null = null) {
  let turn = webChatTurn(flow, start, undefined, undefined, NOW);
  taps.forEach((tap, i) => {
    turn = webChatTurn(flow, turn.state, tap, undefined, later(i + 1));
  });
  return turn;
}

test('a new chat shows the welcome text and the six main options', () => {
  const turn = webChatTurn(flow, null, undefined, undefined, NOW);
  assert.equal(turn.messages[0]?.type, 'text');
  assert.match((turn.messages[0] as { text: string }).text, /Welcome to Keva Ayurveda/);
  assert.equal(turn.reply.kind, 'options');
  assert.deepEqual(
    turn.reply.kind === 'options' ? turn.reply.options.map((o) => o.id) : [],
    ['consult', 'treatments', 'medicines', 'general', 'insurance', 'franchise'],
  );
});

test('the centre list offers Nagarbhavi and Mysore', () => {
  const turn = webPlay(CONSULT_TAPS.slice(0, 3));
  assert.equal(turn.reply.kind, 'options');
  const ids = turn.reply.kind === 'options' ? turn.reply.options.map((o) => o.id) : [];
  assert.ok(ids.includes('nagarbhavi') && ids.includes('mysore'));
});

test('website and WhatsApp save the same booking for the same taps', () => {
  const [wa] = whatsappSaves(CONSULT_TAPS);
  assert.ok(wa, 'the WhatsApp side saves a booking');

  // The website holds the booking and asks who the visitor is first.
  const held = webPlay(CONSULT_TAPS);
  assert.deepEqual(held.reply, { kind: 'contact' });
  assert.equal(held.messages.length, 0);
  assert.equal(held.saves.length, 0);

  const done = webChatTurn(flow, held.state, undefined, CONTACT, later(10));
  assert.equal(done.saves.length, 1);
  const { contact, answers, payment, ...draft } = done.saves[0]!;
  assert.deepEqual(draft, draftFromSave(wa));
  assert.deepEqual(answers, wa.answers);
  assert.deepEqual(payment, wa.payment);
  assert.deepEqual(contact, CONTACT);
  assert.equal(draft.kind, 'appointment');
  assert.equal(draft.location, 'Nagarbhavi');
  assert.equal(draft.preferredDate, firstDay);
  // The thank-you comes after the details, and the chat then offers "back to menu".
  assert.match((done.messages[0] as { text: string }).text, /Thank you for sharing the details/);
  assert.deepEqual(done.reply, { kind: 'none' });
});

test('a second booking in the same chat reuses the details already given', () => {
  const first = webChatTurn(flow, webPlay(CONSULT_TAPS).state, undefined, CONTACT, later(10));
  const again = webChatTurn(flow, first.state, { replyId: MENU_ID }, undefined, later(11));
  const typed = webChatTurn(flow, webChatTurn(flow, again.state, { replyId: 'general' }, undefined, later(12)).state, { text: 'Do you treat migraine?' }, undefined, later(13));
  assert.equal(typed.reply.kind, 'none');
  assert.equal(typed.saves.length, 1);
  assert.equal(typed.saves[0]!.kind, 'enquiry');
  assert.equal(typed.saves[0]!.answers.question?.title, 'Do you treat migraine?');
  assert.deepEqual(typed.saves[0]!.contact, CONTACT);
});

test('Skin Care goes straight to the centre question while its clips are not uploaded', () => {
  const turn = webPlay([{ replyId: 'consult' }, { replyId: 'new' }, { replyId: 'skin' }]);
  assert.equal(turn.messages.length, 1);
  assert.match((turn.messages[0] as { text: string }).text, /centre/);
});

test('a typed question asks for text, and "book" in it goes to the consultation path', () => {
  const asked = webPlay([{ replyId: 'general' }]);
  assert.deepEqual(asked.reply, { kind: 'text', maxLength: 1000 });
  const routed = webChatTurn(flow, asked.state, { text: 'I want to book a consultation' }, undefined, later(2));
  assert.equal(routed.state.node, 'consult_type');
  assert.equal(routed.reply.kind, 'options');
});

test('going back to the menu instead of giving details drops the held booking', () => {
  const held = webPlay(CONSULT_TAPS);
  const back = webChatTurn(flow, held.state, { replyId: MENU_ID }, undefined, later(10));
  assert.equal(back.state.pending, undefined);
  assert.equal(back.saves.length, 0);
  assert.equal(back.state.node, flow.start);
});

test('the state token cannot be changed by the browser', () => {
  const state = webPlay(CONSULT_TAPS).state;
  const token = sealState(state, 'secret');
  assert.deepEqual(openState(token, 'secret', later(10)), state);
  assert.equal(openState(token, 'other-secret', later(10)), null);
  const [body, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...state, answers: { ...state.answers, centre: { id: 'x', title: 'Fake' } } })).toString('base64url');
  assert.equal(openState(`${forged}.${sig}`, 'secret', later(10)), null);
  assert.equal(openState(`${body}`, 'secret', later(10)), null);
  assert.equal(openState(token, 'secret', later(25 * 60)), null, 'older than a day');
});

test('contact details are checked', () => {
  assert.deepEqual(parseContact({ name: 'Asha', phone: '98765 43210' }), {
    ok: true,
    contact: { name: 'Asha', phone: '919876543210' },
  });
  const bad = parseContact({ name: '', phone: '12345', email: 'nope' });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.ok ? [] : bad.fields.sort(), ['email', 'name', 'phone']);
});

test('placeholder media is left out with its caption, and a placeholder WhatsApp link has no address', () => {
  const messages = toWebMessages([
    buildImage({ link: 'https://SUPABASE_PUBLIC_URL/x.jpg', caption: 'About our care' }),
    buildVideo({ link: 'https://SUPABASE_PUBLIC_URL/x.mp4' }),
    buildImage({ link: 'https://example.supabase.co/x.jpg' }),
    buildCtaUrl({ body: 'Chat with us', displayText: 'Chat', url: 'https://wa.me/910000000000' }),
    buildCtaUrl({ body: 'Chat with us', displayText: 'Chat', url: 'https://wa.me/919071208079' }),
  ]);
  assert.deepEqual(messages, [
    { type: 'image', url: 'https://example.supabase.co/x.jpg' },
    { type: 'link', text: 'Chat with us', label: 'Chat', url: null },
    { type: 'link', text: 'Chat with us', label: 'Chat', url: 'https://wa.me/919071208079' },
  ]);
});

test('Keva menu: a clinic consultation offers payment with the visit type; online and treatments do not', () => {
  assert.deepEqual(whatsappSaves(CONSULT_TAPS)[0]?.payment, { visitType: 'new' });
  const online = CONSULT_TAPS.map((t) => (t.replyId === 'nagarbhavi' ? { replyId: 'online' } : t));
  const onlineSave = whatsappSaves(online)[0];
  assert.ok(onlineSave);
  assert.equal(onlineSave.payment, undefined);
  const treatment = whatsappSaves([
    { replyId: 'treatments' },
    { replyId: 'spine' },
    { replyId: 'btm' },
    { replyId: firstDay },
    { replyId: 'google' },
  ])[0];
  assert.ok(treatment, 'the treatment path saves a booking');
  assert.equal(treatment.payment, undefined);
});

test('website chat: the booking released by the visitor details carries the payment offer; online does not', () => {
  const held = webPlay(CONSULT_TAPS);
  assert.equal(held.reply.kind, 'contact');
  const released = webChatTurn(flow, held.state, undefined, CONTACT, later(20));
  assert.equal(released.saves.length, 1);
  assert.deepEqual(released.saves[0]?.payment, { visitType: 'new' });

  const online = webPlay(CONSULT_TAPS.map((t) => (t.replyId === 'nagarbhavi' ? { replyId: 'online' } : t)));
  const onlineSaved = webChatTurn(flow, online.state, undefined, CONTACT, later(20));
  assert.equal(onlineSaved.saves.length, 1);
  assert.equal(onlineSaved.saves[0]?.payment, undefined);
});
