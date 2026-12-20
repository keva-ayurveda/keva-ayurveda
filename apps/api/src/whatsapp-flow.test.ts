import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWhatsappBotFlow, type WhatsappBotFlow } from './lib/whatsapp-bot/flow';
import { HUMAN_ID, MENU_ID, messagesOf, nextDays, step, type BotSession } from './lib/whatsapp-bot/runner';
import type { WhatsAppMessageBody } from './lib/whatsapp-messages';

/** The WhatsApp menu schema and its pure runner, with a neutral "Demo Clinic" fixture. */

const raw = {
  version: 1,
  start: 'main',
  resetKeywords: ['hi', 'hello', 'menu', '0'],
  idleResetMinutes: 30,
  fallbackText: 'Please pick one of the options.',
  confirmation: { text: 'Your visit at {location} is confirmed for {when}' },
  handoff: {
    text: 'A member of our team will reply on this number.',
    ctaUrl: { displayText: 'Message us', url: 'https://wa.me/910000000000' },
  },
  nodes: {
    main: {
      send: [{ type: 'text', body: 'Welcome to Demo Clinic.' }],
      prompt: {
        kind: 'buttons',
        body: 'How can we help?',
        options: [
          { id: 'book', title: 'Book a visit', next: 'concern' },
          { id: 'timings', title: 'Timings', next: 'timings' },
          { id: 'human', title: 'Talk to us', next: 'human' },
        ],
      },
    },
    concern: {
      send: [],
      answerKey: 'concern',
      prompt: {
        kind: 'list',
        body: 'What is the visit about?',
        button: 'Pick one',
        options: [
          { id: 'back', title: 'Back pain', next: 'location' },
          { id: 'skin', title: 'Skin care', next: 'location' },
          { id: 'digest', title: 'Digestion', next: 'location' },
          { id: 'sleep', title: 'Sleep', next: 'location' },
        ],
      },
    },
    location: {
      send: [],
      answerKey: 'location',
      prompt: {
        kind: 'buttons',
        body: 'Which branch?',
        options: [
          { id: 'north', title: 'North Branch', next: 'date' },
          { id: 'south', title: 'South Branch', next: 'date' },
        ],
      },
    },
    date: { send: [], answerKey: 'date', dynamic: { kind: 'next_days', count: 5, next: 'booked' } },
    booked: {
      send: [{ type: 'text', body: 'Thanks, we will confirm your visit shortly.' }],
      action: {
        type: 'save',
        kind: 'appointment',
        fields: { preferredDate: 'date', location: 'location', topic: 'concern' },
      },
      end: true,
    },
    timings: {
      send: [
        { type: 'text', body: 'We are open 9 am to 5 pm, Monday to Saturday.' },
        { type: 'image', link: 'https://example.com/map.jpg', caption: 'How to find us' },
      ],
      footerButtons: ['menu', 'human'],
    },
    human: { send: [], action: { type: 'handoff' }, end: true },
  },
};

function load(input: unknown = raw): WhatsappBotFlow {
  const parsed = parseWhatsappBotFlow(input);
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.error);
  return parsed.flow;
}
const flow = load();
const NOW = new Date('2026-12-06T06:00:00Z'); // 11:30 IST, Sun 6 Dec
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const at = (node: string, answers: BotSession['answers'] = {}, updatedAt = NOW): BotSession => ({
  node,
  answers,
  updatedAt,
});

function interactiveIds(msg: WhatsAppMessageBody | undefined): string[] {
  assert.ok(msg && msg.type === 'interactive', 'expected an interactive message');
  const i = msg.interactive;
  if (i.type === 'button') return i.action.buttons.map((b) => b.reply.id);
  if (i.type === 'list') return i.action.sections.flatMap((s) => s.rows.map((r) => r.id));
  return [];
}
const last = <T>(xs: T[]) => xs[xs.length - 1];

test('a new conversation shows the start node', () => {
  const r = step(flow, null, { text: 'hey there' }, NOW);
  assert.equal(r.session.node, 'main');
  assert.equal(r.outgoing.length, 2);
  assert.deepEqual(r.outgoing[0], { type: 'text', text: { preview_url: false, body: 'Welcome to Demo Clinic.' } });
  assert.deepEqual(interactiveIds(r.outgoing[1]), ['book', 'timings', 'human']);
  assert.deepEqual(r.effects, []);
});

test('booking path: main → concern → location → date → save with ISO date and titles', () => {
  let r = step(flow, at('main'), { replyId: 'book' }, NOW);
  assert.equal(r.session.node, 'concern');
  const list = r.outgoing[0];
  assert.ok(list?.type === 'interactive' && list.interactive.type === 'list');
  assert.equal(list.interactive.action.button, 'Pick one');
  assert.deepEqual(interactiveIds(list), ['back', 'skin', 'digest', 'sleep']);

  r = step(flow, r.session, { replyId: 'skin' }, later(1));
  assert.equal(r.session.node, 'location');
  assert.deepEqual(r.session.answers.concern, { id: 'skin', title: 'Skin care' });

  r = step(flow, r.session, { replyId: 'south' }, later(2));
  assert.equal(r.session.node, 'date');
  const dates = r.outgoing[0];
  assert.ok(dates?.type === 'interactive' && dates.interactive.type === 'list');
  assert.equal(dates.interactive.action.button, 'Choose');
  const rows = dates.interactive.action.sections[0]!.rows;
  assert.deepEqual(rows[0], { id: '2026-12-07', title: 'Mon, 07 Dec' });
  assert.equal(rows.length, 5);

  r = step(flow, r.session, { replyId: '2026-12-08' }, later(3));
  assert.equal(r.session.node, 'booked');
  assert.deepEqual(r.outgoing, [
    { type: 'text', text: { preview_url: false, body: 'Thanks, we will confirm your visit shortly.' } },
  ]);
  assert.deepEqual(r.effects, [
    {
      type: 'save',
      kind: 'appointment',
      fields: { preferredDate: '2026-12-08', location: 'South Branch', topic: 'Skin care' },
      answers: {
        concern: { id: 'skin', title: 'Skin care' },
        location: { id: 'south', title: 'South Branch' },
        date: { id: '2026-12-08', title: 'Tue, 08 Dec' },
      },
    },
  ]);

  // After the end node the next message starts the menu again.
  r = step(flow, r.session, { text: 'thanks' }, later(4));
  assert.equal(r.session.node, 'main');
  assert.deepEqual(r.session.answers, {});
});

test('Q&A path: answer + footer buttons, and "Back to menu" returns to start', () => {
  let r = step(flow, at('main'), { replyId: 'timings' }, NOW);
  assert.equal(r.session.node, 'timings');
  assert.equal(r.outgoing.length, 3);
  assert.equal(r.outgoing[0]?.type, 'text');
  assert.deepEqual(r.outgoing[1], {
    type: 'image',
    image: { link: 'https://example.com/map.jpg', caption: 'How to find us' },
  });
  const footer = r.outgoing[2];
  assert.ok(footer?.type === 'interactive' && footer.interactive.type === 'button');
  assert.deepEqual(
    footer.interactive.action.buttons.map((b) => b.reply),
    [
      { id: MENU_ID, title: 'Back to menu' },
      { id: HUMAN_ID, title: 'Talk to us' },
    ],
  );

  r = step(flow, r.session, { replyId: MENU_ID }, later(1));
  assert.equal(r.session.node, 'main');
  assert.deepEqual(interactiveIds(last(r.outgoing)), ['book', 'timings', 'human']);
  assert.deepEqual(r.effects, []);
});

test('"Talk to us" emits a handoff effect and the cta_url', () => {
  const expected = {
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: 'A member of our team will reply on this number.' },
      action: { name: 'cta_url', parameters: { display_text: 'Message us', url: 'https://wa.me/910000000000' } },
    },
  };
  // From an answer's footer button.
  let r = step(flow, at('timings'), { replyId: HUMAN_ID }, NOW);
  assert.deepEqual(r.effects, [{ type: 'handoff' }]);
  assert.deepEqual(r.outgoing, [expected]);
  assert.equal(r.session.node, 'main');

  // From a menu option leading to a node with a handoff action.
  r = step(flow, at('main'), { replyId: 'human' }, NOW);
  assert.deepEqual(r.effects, [{ type: 'handoff' }]);
  assert.deepEqual(r.outgoing, [expected]);

  // Without a ctaUrl the handoff text goes as plain text.
  const plain = load({ ...raw, handoff: { text: 'We will reply soon.' } });
  r = step(plain, at('timings'), { replyId: HUMAN_ID }, NOW);
  assert.deepEqual(r.outgoing, [{ type: 'text', text: { preview_url: false, body: 'We will reply soon.' } }]);
});

test('a wrong answer gets the fallback and the same prompt, without moving on', () => {
  const session = at('location', { concern: { id: 'back', title: 'Back pain' } });
  const r = step(flow, session, { text: 'tomorrow please' }, later(5));
  assert.equal(r.session.node, 'location');
  assert.deepEqual(r.session.answers, session.answers);
  assert.equal(r.outgoing.length, 2);
  assert.deepEqual(r.outgoing[0], {
    type: 'text',
    text: { preview_url: false, body: 'Please pick one of the options.' },
  });
  assert.deepEqual(interactiveIds(r.outgoing[1]), ['north', 'south']);
  assert.deepEqual(r.effects, []);
  // Out of range and unknown reply ids are wrong answers too.
  assert.equal(step(flow, session, { text: '7' }, NOW).session.node, 'location');
  assert.equal(step(flow, session, { replyId: 'east' }, NOW).session.node, 'location');
});

test('"menu" resets, in any case and with spaces, and clears answers', () => {
  const session = at('location', { concern: { id: 'back', title: 'Back pain' } });
  for (const text of ['menu', '  MENU ', 'Hi', '0']) {
    const r = step(flow, session, { text }, NOW);
    assert.equal(r.session.node, 'main', text);
    assert.deepEqual(r.session.answers, {});
  }
});

test('an idle session starts again from start', () => {
  const session = at('location', { concern: { id: 'back', title: 'Back pain' } }, NOW);
  assert.equal(step(flow, session, { replyId: 'north' }, later(30)).session.node, 'date');
  const r = step(flow, session, { replyId: 'north' }, later(31));
  assert.equal(r.session.node, 'main');
  assert.deepEqual(r.session.answers, {});
  assert.deepEqual(r.effects, []);
});

test('a session on a node the edited flow no longer has starts again from start', () => {
  for (const node of ['removed', '__proto__', 'constructor']) {
    const r = step(flow, at(node, { concern: { id: 'back', title: 'Back pain' } }), { replyId: 'north' }, NOW);
    assert.equal(r.session.node, 'main', node);
    assert.deepEqual(r.session.answers, {});
    assert.deepEqual(interactiveIds(last(r.outgoing)), ['book', 'timings', 'human']);
    assert.deepEqual(r.effects, []);
  }
});

test('a typed number or keycap picks by position', () => {
  for (const text of ['2', '2️⃣', '2.', '2)', ' 2 ']) {
    assert.equal(step(flow, at('main'), { text }, NOW).session.node, 'timings', text);
  }
  assert.equal(step(flow, at('concern'), { text: '4' }, NOW).session.answers.concern?.title, 'Sleep');
});

test('a unique title prefix picks the option', () => {
  assert.deepEqual(step(flow, at('concern'), { text: 'back' }, NOW).session.answers.concern, {
    id: 'back',
    title: 'Back pain',
  });
  assert.equal(step(flow, at('concern'), { text: 'SK' }, NOW).session.answers.concern?.id, 'skin');
  assert.equal(step(flow, at('concern'), { text: 'sl' }, NOW).session.answers.concern?.id, 'sleep');
  // One character, or a prefix shared by two options, is not enough.
  assert.equal(step(flow, at('concern'), { text: 's' }, NOW).session.node, 'concern');
  assert.equal(step(flow, at('location'), { text: 'branch' }, NOW).session.node, 'location');
  assert.equal(step(flow, at('main'), { text: 'Talk' }, NOW).effects[0]?.type, 'handoff');
});

test('next_days uses the date in Asia/Kolkata around midnight UTC', () => {
  // 18:29 UTC is still 6 Dec 23:59 in India; 19:00 UTC is already 7 Dec 00:30.
  assert.equal(nextDays(new Date('2026-12-06T18:29:00Z'), 1)[0]?.id, '2026-12-07');
  assert.deepEqual(nextDays(new Date('2026-12-06T19:00:00Z'), 2), [
    { id: '2026-12-08', title: 'Tue, 08 Dec' },
    { id: '2026-12-09', title: 'Wed, 09 Dec' },
  ]);
  // Month and year roll over.
  assert.deepEqual(
    nextDays(new Date('2026-12-30T20:00:00Z'), 2).map((d) => d.id),
    ['2027-01-01', '2027-01-02'],
  );
  // The date list sent at 19:00 UTC starts on 8 Dec, and a typed "1" picks that day.
  const asked = at('location', {}, new Date('2026-12-06T18:58:00Z'));
  const r = step(flow, asked, { replyId: 'north' }, new Date('2026-12-06T19:00:00Z'));
  assert.deepEqual(interactiveIds(r.outgoing[0]).slice(0, 1), ['2026-12-08']);
  const picked = step(flow, r.session, { text: '1' }, new Date('2026-12-06T19:05:00Z'));
  assert.equal(picked.effects[0]?.type === 'save' && picked.effects[0].fields.preferredDate, '2026-12-08');
});

// ---- Schema ----

type RawFlow = typeof raw & { nodes: Record<string, unknown> };
function withChange(change: (f: RawFlow) => void): unknown {
  const copy = structuredClone(raw) as RawFlow;
  change(copy);
  return copy;
}
function rejects(input: unknown, pattern: RegExp) {
  const parsed = parseWhatsappBotFlow(input);
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.match(parsed.error, pattern);
}

test('the schema accepts the fixture', () => {
  assert.equal(parseWhatsappBotFlow(raw).ok, true);
});

test('the schema rejects a missing start node', () => {
  rejects({ ...raw, start: 'welcome' }, /start node "welcome" does not exist/);
});

test('the schema rejects a next that points nowhere', () => {
  rejects(
    withChange((f) => (f.nodes.main.prompt.options[0]!.next = 'nowhere')),
    /nodes\.main\.prompt\.options\.0\.next: next node "nowhere"/,
  );
  rejects(
    withChange((f) => (f.nodes.date.dynamic.next = 'nowhere')),
    /nodes\.date\.dynamic\.next/,
  );
});

test('the schema rejects 4 buttons and 11 list rows', () => {
  rejects(
    withChange((f) => f.nodes.main.prompt.options.push({ id: 'four', title: 'Four', next: 'main' })),
    /at most 3 options/,
  );
  rejects(
    withChange((f) => {
      const opts = f.nodes.concern.prompt.options;
      for (let i = opts.length; i < 11; i++) opts.push({ id: `o${i}`, title: `Option ${i}`, next: 'location' });
    }),
    /at most 10 options/,
  );
});

test('the schema rejects a dynamic count outside 1-10', () => {
  rejects(withChange((f) => (f.nodes.date.dynamic.count = 11)), /count must be between 1 and 10/);
  rejects(withChange((f) => (f.nodes.date.dynamic.count = 0)), /count must be between 1 and 10/);
});

test('the schema rejects save fields naming an unknown answerKey', () => {
  rejects(
    withChange((f) => (f.nodes.booked.action.fields.topic = 'symptom')),
    /nodes\.booked\.action\.fields\.topic: no node sets answerKey "symptom"/,
  );
});

test('the schema rejects footerButtons ["human"] without a handoff block', () => {
  rejects(
    withChange((f) => {
      delete (f as { handoff?: unknown }).handoff;
    }),
    /nodes\.timings\.footerButtons: a "human" footer button needs a top-level handoff block/,
  );
  // A menu-only footer is fine without one.
  assert.equal(
    parseWhatsappBotFlow(
      withChange((f) => {
        delete (f as { handoff?: unknown }).handoff;
        f.nodes.timings.footerButtons = ['menu'];
        delete (f.nodes.human as { action?: unknown }).action; // a handoff action needs the block too
      }),
    ).ok,
    true,
  );
});

test('the schema rejects duplicate and reserved option ids', () => {
  rejects(withChange((f) => (f.nodes.location.prompt.options[1]!.id = 'north')), /duplicate option id "north"/);
  rejects(withChange((f) => (f.nodes.location.prompt.options[1]!.id = '__menu')), /may not start with "__"/);
});

test('the schema rejects a handoff action without a top-level handoff block', () => {
  rejects(
    withChange((f) => {
      delete (f as { handoff?: unknown }).handoff;
      f.nodes.timings.footerButtons = ['menu']; // so the handoff action is the first problem
    }),
    /nodes\.human\.action: a handoff action needs a top-level handoff block/,
  );
});

test('the schema rejects an action on the start node', () => {
  rejects(
    withChange((f) => ((f.nodes.main as { action?: unknown }).action = { type: 'handoff' })),
    /nodes\.main\.action: the start node may not have an action/,
  );
  rejects(
    withChange(
      (f) => ((f.nodes.main as { action?: unknown }).action = { type: 'save', kind: 'enquiry', fields: {} }),
    ),
    /nodes\.main\.action: the start node may not have an action/,
  );
});

// ---- Typed answers (input nodes) ----

const typedRaw = {
  ...raw,
  nodes: {
    ...raw.nodes,
    main: {
      ...raw.nodes.main,
      prompt: {
        ...raw.nodes.main.prompt,
        options: [
          { id: 'book', title: 'Book a visit', next: 'concern' },
          { id: 'ask', title: 'Ask a question', next: 'question' },
          { id: 'human', title: 'Talk to us', next: 'human' },
        ],
      },
    },
    question: {
      send: [],
      answerKey: 'question',
      input: {
        body: 'Please type your question below',
        next: 'asked',
        maxLength: 20,
        routes: [{ keywords: ['book', 'appointment'], next: 'concern' }],
      },
    },
    asked: {
      send: [{ type: 'text', body: 'Thanks for asking! Our team will get back to you.' }],
      action: { type: 'save', kind: 'enquiry', fields: { topic: 'question' } },
      end: true,
    },
  },
};
const typedFlow = load(typedRaw);

test('typed input: asks its question as plain text and keeps the typed answer', () => {
  let r = step(typedFlow, at('main'), { replyId: 'ask' }, NOW);
  assert.equal(r.session.node, 'question');
  assert.deepEqual(r.outgoing, [
    { type: 'text', text: { preview_url: false, body: 'Please type your question below' } },
  ]);

  r = step(typedFlow, r.session, { text: '  Do you do physio?  ' }, later(1));
  assert.equal(r.session.node, 'asked');
  assert.deepEqual(r.session.answers.question, { id: 'typed', title: 'Do you do physio?' });
  assert.deepEqual(r.effects, [
    {
      type: 'save',
      kind: 'enquiry',
      fields: { topic: 'Do you do physio?' },
      answers: { question: { id: 'typed', title: 'Do you do physio?' } },
    },
  ]);
});

test('typed input: a keyword route goes to its node, on whole words only', () => {
  const r = step(typedFlow, at('question'), { text: 'I want to BOOK an appointment' }, NOW);
  assert.equal(r.session.node, 'concern');
  assert.deepEqual(r.session.answers.question, { id: 'typed', title: 'I want to BOOK an ap' });

  const notAWord = step(typedFlow, at('question'), { text: 'Facebook ads?' }, NOW);
  assert.equal(notAWord.session.node, 'asked');
});

test('typed input: long text is cut to maxLength', () => {
  const r = step(typedFlow, at('question'), { text: 'x'.repeat(50) }, NOW);
  assert.equal(r.session.answers.question?.title.length, 20);
});

test('typed input: a tap or a photo gets the fallback and the question again', () => {
  for (const input of [{ replyId: 'skin' }, {}]) {
    const r = step(typedFlow, at('question'), input, later(1));
    assert.equal(r.session.node, 'question');
    assert.deepEqual(r.outgoing, [
      { type: 'text', text: { preview_url: false, body: 'Please pick one of the options.' } },
      { type: 'text', text: { preview_url: false, body: 'Please type your question below' } },
    ]);
    assert.deepEqual(r.effects, []);
  }
});

test('typed input: reset words still start again', () => {
  const r = step(typedFlow, at('question'), { text: 'Hi' }, NOW);
  assert.equal(r.session.node, 'main');
});

test('typed input: schema rules', () => {
  const bad = (node: object) =>
    parseWhatsappBotFlow({ ...typedRaw, nodes: { ...typedRaw.nodes, question: node } });
  const input = { body: 'Type it', next: 'asked' };
  assert.match(String((bad({ send: [], input }) as { error?: string }).error), /needs an answerKey/);
  assert.match(
    String((bad({ send: [], answerKey: 'q', input: { ...input, next: 'nowhere' } }) as { error?: string }).error),
    /next node "nowhere"/,
  );
  assert.match(
    String(
      (bad({ send: [], answerKey: 'q', input: { ...input, routes: [{ keywords: ['x'], next: 'nowhere' }] } }) as {
        error?: string;
      }).error,
    ),
    /routes\.0\.next/,
  );
  assert.match(
    String((bad({ send: [], answerKey: 'q', input, prompt: raw.nodes.main.prompt }) as { error?: string }).error),
    /not more/,
  );
});

test('a letter picks an option by position ("B", "c)")', () => {
  let r = step(flow, at('concern'), { text: 'B' }, NOW);
  assert.deepEqual(r.session.answers.concern, { id: 'skin', title: 'Skin care' });
  r = step(flow, at('concern'), { text: 'c)' }, NOW);
  assert.deepEqual(r.session.answers.concern, { id: 'digest', title: 'Digestion' });
  r = step(flow, at('concern'), { text: 'z' }, NOW);
  assert.equal(r.session.node, 'concern');
});

test('text prompt: sends its body as plain text and takes a typed letter, number or title', () => {
  const textFlow = load({
    ...raw,
    nodes: {
      ...raw.nodes,
      concern: {
        ...raw.nodes.concern,
        prompt: { kind: 'text', body: 'What is the visit about?\nA. Back pain\nB. Skin care', options: raw.nodes.concern.prompt.options },
      },
    },
  });
  let r = step(textFlow, at('main'), { replyId: 'book' }, NOW);
  assert.deepEqual(r.outgoing, [
    { type: 'text', text: { preview_url: false, body: 'What is the visit about?\nA. Back pain\nB. Skin care' } },
  ]);
  r = step(textFlow, at('concern'), { text: 'b' }, NOW);
  assert.deepEqual(r.session.answers.concern, { id: 'skin', title: 'Skin care' });
  r = step(textFlow, at('concern'), { text: 'Digestion' }, NOW);
  assert.deepEqual(r.session.answers.concern, { id: 'digest', title: 'Digestion' });
  r = step(textFlow, at('concern'), { text: 'something else' }, NOW);
  assert.equal(r.session.node, 'concern');
  assert.equal(r.outgoing.length, 2);
});

/** The fixture with a payment offer on the booking save (consultation module, see CONSULTATION.md). */
function withPayment(payment: unknown) {
  const copy = structuredClone(raw) as typeof raw & { nodes: { booked: { action: Record<string, unknown> } } };
  copy.nodes.booked.action = { ...copy.nodes.booked.action, payment };
  return copy;
}

test('a save action may offer payment; its answer keys must exist', () => {
  const badVisit = parseWhatsappBotFlow(withPayment({ visitType: 'nope' }));
  assert.equal(badVisit.ok, false);
  assert.match(badVisit.ok ? '' : badVisit.error, /visitType/);
  const badSkip = parseWhatsappBotFlow(withPayment({ skipIf: { nope: ['x'] } }));
  assert.equal(badSkip.ok, false);
  assert.match(badSkip.ok ? '' : badSkip.error, /skipIf/);
  assert.ok(parseWhatsappBotFlow(withPayment({ visitType: 'concern', skipIf: { location: ['south'] } })).ok);
});

test('a save with a payment offer carries it, unless an answer is in skipIf', () => {
  const paying = load(withPayment({ visitType: 'concern', skipIf: { location: ['south'] } }));
  const save = (branch: string) => {
    const answers = { concern: { id: 'back', title: 'Back pain' }, location: { id: branch, title: branch } };
    const day = nextDays(NOW, 5)[0]!;
    const r = step(paying, at('date', answers), { replyId: day.id }, later(1));
    const effect = r.effects.find((e) => e.type === 'save');
    assert.ok(effect && effect.type === 'save');
    return effect;
  };
  // The offer names the step that saved it and holds that step's messages, which leave `outgoing`.
  assert.deepEqual(save('north').payment, { visitType: 'back', node: 'booked', thanks: messagesOf(paying, 'booked') });
  assert.equal(save('south').payment, undefined);
  // A save without a payment block carries none.
  const plain = step(flow, at('date', { concern: { id: 'back', title: 'Back pain' } }), { replyId: nextDays(NOW, 5)[0]!.id }, later(1));
  const effect = plain.effects.find((e) => e.type === 'save');
  assert.ok(effect && effect.type === 'save');
  assert.equal(effect.payment, undefined);
});

test('askAfterBooking: only on a question whose options all lead to the same step, never the start', () => {
  const skip = (f: RawFlow, node: string) => ((f.nodes as Record<string, Record<string, unknown>>)[node]!.askAfterBooking = true);
  // Every branch answer goes on to `date`: the website chat may skip the question.
  assert.ok(parseWhatsappBotFlow(withChange((f) => skip(f, 'location'))).ok);
  rejects(withChange((f) => skip(f, 'main')), /nodes\.main\.askAfterBooking: .*same next step/);
  rejects(withChange((f) => skip(f, 'date')), /nodes\.date\.askAfterBooking: .*question with options/);
  rejects(
    withChange((f) => {
      f.start = 'location';
      skip(f, 'location');
    }),
    /nodes\.location\.askAfterBooking: the start node/,
  );
});
