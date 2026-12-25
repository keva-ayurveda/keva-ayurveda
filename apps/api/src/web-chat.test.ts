import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWhatsappBotFlow, type WhatsappBotFlow } from './lib/whatsapp-bot/flow';
import { draftFromSave } from './lib/whatsapp-bot/inbound';
import { bookingFlow, MENU_ID, nextDays, step, type BotInput, type BotSession, type Effect } from './lib/whatsapp-bot/runner';
import {
  openState,
  parseContact,
  sealState,
  releaseThanks,
  thanksTexts,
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

/** Taps for a consultation at Nagpur: main → Consultation → New → Back pain → Nagpur → first day. */
const CONSULT_TAPS: BotInput[] = [
  { replyId: 'consult' },
  { replyId: 'new' },
  { replyId: 'spine' },
  { replyId: 'nagpur' },
  { replyId: firstDay },
];

/** The same taps on the website ("How did you hear about us?" is asked after the booking on both). */
const WEB_CONSULT_TAPS: BotInput[] = CONSULT_TAPS;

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

test('the centre list offers Nagpur, and "More centres" leads to Nagarbhavi and Mysore', () => {
  // WhatsApp allows ten rows a list, so the partner clinics sit in a second list (22 Dec 2026).
  const idsOf = (turn: ReturnType<typeof webPlay>) => (turn.reply.kind === 'options' ? turn.reply.options.map((o) => o.id) : []);
  const first = webPlay(CONSULT_TAPS.slice(0, 3));
  assert.equal(first.reply.kind, 'options');
  assert.ok(idsOf(first).length <= 10);
  assert.ok(idsOf(first).includes('nagpur') && idsOf(first).includes('online') && idsOf(first).includes('more_centres'));
  assert.deepEqual(idsOf(webPlay([...CONSULT_TAPS.slice(0, 3), { replyId: 'more_centres' }])), ['nagarbhavi', 'mysore']);
});

test('a centre chosen from "More centres" is the one saved', () => {
  const taps: BotInput[] = [...CONSULT_TAPS.slice(0, 3), { replyId: 'more_centres' }, { replyId: 'mysore' }, { replyId: firstDay }];
  const [wa] = whatsappSaves(taps);
  assert.ok(wa, 'the WhatsApp side saves a booking');
  assert.equal(draftFromSave(wa).location, 'Mysore');
});

test('website and WhatsApp save the same booking for the same taps', () => {
  const [wa] = whatsappSaves(CONSULT_TAPS);
  assert.ok(wa, 'the WhatsApp side saves a booking');

  // The website holds the booking and asks who the visitor is first.
  const held = webPlay(WEB_CONSULT_TAPS);
  assert.deepEqual(held.reply, { kind: 'contact' });
  assert.equal(held.messages.length, 0);
  assert.equal(held.saves.length, 0);

  const done = webChatTurn(flow, held.state, undefined, CONTACT, later(10));
  assert.equal(done.saves.length, 1);
  const { contact, answers, payment, ask, ...draft } = done.saves[0]!;
  assert.equal(ask, wa.ask);
  assert.deepEqual(draft, draftFromSave(wa));
  assert.deepEqual(answers, wa.answers);
  assert.deepEqual(payment, { visitType: 'new', node: 'consult_booked', thanks: toWebMessages(wa.payment!.thanks) });
  assert.deepEqual(contact, CONTACT);
  assert.equal(draft.kind, 'appointment');
  assert.equal(draft.location, 'Nagpur - Maharashtra');
  assert.equal(draft.preferredDate, firstDay);
  // A consultation offered for payment keeps its thank-you for after the choice; the chat then offers "back to menu".
  assert.equal(done.messages.length, 0);
  assert.match((payment!.thanks[0] as { text: string }).text, /Thank you for sharing the details/);
  assert.deepEqual(done.reply, { kind: 'none' });
});

test('a second booking in the same chat reuses the details already given', () => {
  const first = webChatTurn(flow, webPlay(WEB_CONSULT_TAPS).state, undefined, CONTACT, later(10));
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
  const held = webPlay(WEB_CONSULT_TAPS);
  const back = webChatTurn(flow, held.state, { replyId: MENU_ID }, undefined, later(10));
  assert.equal(back.state.pending, undefined);
  assert.equal(back.saves.length, 0);
  assert.equal(back.state.node, flow.start);
});

test('the state token cannot be changed by the browser', () => {
  const state = webPlay(WEB_CONSULT_TAPS).state;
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
  const payment = whatsappSaves(CONSULT_TAPS)[0]?.payment;
  assert.equal(payment?.visitType, 'new');
  assert.equal(payment?.node, 'consult_booked');
  const online = CONSULT_TAPS.map((t) => (t.replyId === 'nagpur' ? { replyId: 'online' } : t));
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
  const held = webPlay(WEB_CONSULT_TAPS);
  assert.equal(held.reply.kind, 'contact');
  const released = webChatTurn(flow, held.state, undefined, CONTACT, later(20));
  assert.equal(released.saves.length, 1);
  assert.equal(released.saves[0]?.payment?.visitType, 'new');
  assert.deepEqual(released.saves[0]?.payment?.thanks.map((m) => m.type), ['text', 'text']);
  assert.equal(released.messages.length, 0);

  const online = webPlay(WEB_CONSULT_TAPS.map((t) => (t.replyId === 'nagpur' ? { replyId: 'online' } : t)));
  const onlineSaved = webChatTurn(flow, online.state, undefined, CONTACT, later(20));
  assert.equal(onlineSaved.saves.length, 1);
  assert.equal(onlineSaved.saves[0]?.payment, undefined);
  // No payment to choose: the thank-you shows straight after the details, as before.
  assert.match((onlineSaved.messages[0] as { text: string }).text, /Thank you for sharing the details/);
});

/** The last step's messages and save, played through the WhatsApp runner. */
function lastStep(taps: BotInput[]) {
  let session: BotSession | null = step(flow, null, {}, NOW).session;
  let last!: ReturnType<typeof step>;
  taps.forEach((tap, i) => {
    last = step(flow, session, tap, later(i + 1));
    session = last.session;
  });
  const save = last.effects.find((e): e is Extract<Effect, { type: 'save' }> => e.type === 'save');
  const texts = last.outgoing.map((m) => (m.type === 'text' ? m.text.body : ''));
  return { save, texts };
}

test('WhatsApp: a consultation offered for payment holds its thank-you; a treatment booking sends it at once', () => {
  const consult = lastStep(CONSULT_TAPS);
  assert.equal(consult.texts.some((t) => /Thank you for sharing/.test(t)), false);
  assert.equal(consult.save?.payment?.thanks.length, 2);
  assert.match(
    (consult.save?.payment?.thanks[0] as { text: { body: string } }).text.body,
    /Thank you for sharing the details/,
  );
  assert.match((consult.save?.payment?.thanks[1] as { text: { body: string } }).text.body, /See you soon/);

  const treatment = lastStep([
    { replyId: 'treatments' },
    { replyId: 'spine' },
    { replyId: 'btm' },
    { replyId: firstDay },
    { replyId: 'google' },
  ]);
  assert.equal(treatment.save?.payment, undefined);
  assert.equal(treatment.texts.some((t) => /Thank you for sharing/.test(t)), true);
});

test('website chat: an offer carries the held thank-you; a save with no offer shows it with the turn', () => {
  const released = webChatTurn(flow, webPlay(WEB_CONSULT_TAPS).state, undefined, CONTACT, later(20));
  const save = released.saves[0]!;
  const offer = { appointmentId: 'a1' };

  const offered = releaseThanks(released.messages, [{ save, offer }]);
  assert.deepEqual(offered.messages, []);
  assert.deepEqual(offered.offer, { appointmentId: 'a1', thanks: save.payment!.thanks });

  // Fees unusable, or a repeat of a booking just saved: no offer, so nothing waits for a choice.
  const none = releaseThanks(released.messages, [{ save, offer: null }]);
  assert.equal(none.offer, null);
  assert.deepEqual(none.messages, save.payment!.thanks);

  // A save with no payment adds nothing: its thank-you is already in the turn's messages.
  const { payment: _payment, ...plain } = save;
  assert.deepEqual(releaseThanks([{ type: 'text', text: 'hi' }], [{ save: plain, offer: null }]), {
    messages: [{ type: 'text', text: 'hi' }],
    offer: null,
  });
});

test('thanksTexts: the text messages of the step that saved the booking; nothing for an unknown step', () => {
  const texts = thanksTexts(flow, 'consult_booked');
  assert.equal(texts.length, 2);
  assert.match(texts[0]!, /Thank you for sharing the details/);
  assert.match(texts[1]!, /See you soon at \*Keva Ayurveda\*/);
  assert.deepEqual(thanksTexts(flow, 'no_such_step'), []);
  assert.deepEqual(thanksTexts(flow, undefined), []);
  assert.deepEqual(thanksTexts(null, 'consult_booked'), []);
});

test('website chat: a booking held in a state sealed before the thank-you was held still saves', () => {
  const held = webPlay(WEB_CONSULT_TAPS);
  const old = {
    ...held.state,
    pending: {
      ...held.state.pending!,
      saves: held.state.pending!.saves.map((s) => ({ ...s, payment: { visitType: 'new' } })),
    },
  } as unknown as WebState;
  const released = webChatTurn(flow, old, undefined, CONTACT, later(20));
  assert.equal(released.saves.length, 1);
  assert.deepEqual(released.saves[0]?.payment?.thanks, []);
});

test('consultation: "How did you hear about us?" waits until after the booking, on WhatsApp and the website', () => {
  // After the date both save straight away; the save names the question to ask once the booking is confirmed.
  const [wa] = whatsappSaves(CONSULT_TAPS);
  assert.equal(wa?.ask, 'consult_heard');
  assert.equal(wa?.fields.source, undefined);
  assert.equal(lastStep(CONSULT_TAPS).texts.some((t) => /How did you hear/.test(t)), false);

  const held = webPlay(WEB_CONSULT_TAPS);
  assert.deepEqual(held.reply, { kind: 'contact' });
  const saved = webChatTurn(flow, held.state, undefined, CONTACT, later(10)).saves[0]!;
  assert.equal(saved.heardFrom, null);
  assert.equal(saved.ask, 'consult_heard');

  // Treatments still ask it in place.
  const treatment = webPlay([{ replyId: 'treatments' }, { replyId: 'spine' }, { replyId: 'btm' }, { replyId: firstDay }]);
  assert.equal(treatment.reply.kind, 'options');
});

test('bookingFlow: every way into an after-booking question leads past it, to a save that names it', () => {
  const run = bookingFlow(flow);
  const intoHeard = Object.entries(run.nodes).filter(([, n]) =>
    [n.dynamic?.next, n.input?.next, ...(n.prompt?.options.map((o) => o.next) ?? [])].includes('consult_heard'),
  );
  assert.deepEqual(intoHeard, []);
  assert.equal(run.nodes.consult_booked?.askAfter, 'consult_heard');
  assert.equal(run.nodes.treatment_booked?.askAfter, undefined);
  assert.ok(run.nodes.consult_heard, 'a chat sealed on that step can still answer it');
  assert.equal(bookingFlow(flow), run, 'worked out once per menu');
});

test('confirmedMessages: the thank-you, then "How did you hear about us?" answering for this booking', async () => {
  const { confirmedMessages, askAfterMessages } = await import('./lib/consultation-thanks');
  const { heardReplyId } = await import('./lib/consultation-offer');
  const id = '11111111-2222-4333-8444-555555555555';
  const out = confirmedMessages(flow, { node: 'consult_booked', ask: 'consult_heard' }, id);
  assert.deepEqual(out.map((m) => m.type), ['text', 'text', 'interactive']);
  const list = (out[2] as { interactive: { body: { text: string }; action: { sections: { rows: { id: string }[] }[] } } })
    .interactive;
  assert.match(list.body.text, /How did you hear about us/);
  assert.equal(list.action.sections[0]!.rows[0]!.id, heardReplyId(id, 'google'));
  // No question named, or one the menu no longer has: the thank-you alone.
  assert.equal(confirmedMessages(flow, { node: 'consult_booked' }, id).length, 2);
  assert.deepEqual(askAfterMessages(flow, 'gone', id), []);
});
