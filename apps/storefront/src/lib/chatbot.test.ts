import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatOffer } from "@store/storefront-kit";
import { formatInr } from "../components/store/cart/money";
import { chatbot } from "../content/chatbot";
import {
  chatReducer,
  formatWhatsappText,
  initialChatState,
  isSettled,
  MENU_ID,
  normalisePhone,
  offerView,
  payAtCentreReply,
  payLinkHref,
  postChat,
  shortDate,
  typingDelayMs,
  validateEmail,
  validateName,
  validatePhone,
  type ChatState,
  type ChatTurn,
} from "./chatbot";

const PROMPT = chatbot.messages.contact;

const menuTurn: ChatTurn = {
  state: "t1",
  messages: [{ type: "text", text: "Hi 👋 Welcome to Keva Ayurveda" }],
  reply: { kind: "options", options: [{ id: "consult", title: "Consultation" }, { id: "general", title: "General Enquiry" }] },
};

/** Start a chat and receive the menu, with every message settled. */
function started(): ChatState {
  let s = chatReducer(initialChatState(), { type: "send", request: {} });
  s = chatReducer(s, { type: "received", turn: menuTurn, contactPrompt: PROMPT });
  for (const m of s.messages) s = chatReducer(s, { type: "settle", id: m.id });
  return s;
}

test("starting sends no bubble, then shows the menu once its message has played", () => {
  const sending = chatReducer(initialChatState(), { type: "send", request: {} });
  assert.equal(sending.status, "sending");
  assert.equal(sending.messages.length, 0);
  const got = chatReducer(sending, { type: "received", turn: menuTurn });
  assert.equal(got.status, "ready");
  assert.equal(got.token, "t1");
  assert.equal(isSettled(got), false);
  assert.equal(isSettled(started()), true);
});

test("a tap adds the visitor's bubble, remembers the choice and cannot be sent twice", () => {
  const s = chatReducer(started(), {
    type: "send",
    request: { state: "t1", input: { replyId: "consult" } },
    label: "Consultation",
    choice: "consult",
  });
  assert.deepEqual(s.messages.at(-1), { id: 2, from: "user", text: "Consultation" });
  assert.equal(s.lastChoice, "consult");
  assert.equal(s.reply, null);
  assert.equal(chatReducer(s, { type: "send", request: {}, label: "again" }), s);
});

test("when the menu asks for details the site adds its own line before the form", () => {
  let s = chatReducer(started(), { type: "send", request: { state: "t1", input: { replyId: "google" } }, label: "Google" });
  s = chatReducer(s, { type: "received", turn: { state: "t2", messages: [], reply: { kind: "contact" } }, contactPrompt: PROMPT });
  const last = s.messages.at(-1);
  assert.ok(last && last.from === "bot" && last.type === "text" && last.text === PROMPT);
  assert.deepEqual(s.reply, { kind: "contact" });
});

test("details the API refuses are asked for again; other failures offer a retry", () => {
  const details = { state: "t2", contact: { name: "Asha", phone: "9876543210" } };
  const refused = chatReducer(chatReducer(started(), { type: "send", request: details, label: "Asha" }), {
    type: "failed",
    fields: ["phone"],
  });
  assert.equal(refused.status, "ready");
  assert.deepEqual(refused.reply, { kind: "contact" });
  assert.deepEqual(refused.refused, ["phone"]);

  const failed = chatReducer(chatReducer(started(), { type: "send", request: details, label: "Asha" }), { type: "failed" });
  assert.equal(failed.status, "failed");
  assert.deepEqual(failed.pending, details);
  const retrying = chatReducer(failed, { type: "retry" });
  assert.equal(retrying.status, "sending");
});

test("an accepted set of details marks the chat as saved, and the next tap clears it", () => {
  let s = chatReducer(started(), { type: "send", request: { state: "t2", contact: { name: "Asha", phone: "9876543210" } }, label: "Asha" });
  s = chatReducer(s, { type: "received", turn: { state: "t3", messages: [{ type: "text", text: "Thank you" }], reply: { kind: "none" } } });
  assert.equal(s.saved, true);
  s = chatReducer(s, { type: "send", request: { state: "t3", input: { replyId: MENU_ID } }, label: "Back to menu" });
  assert.equal(s.saved, false);
});

test("restart forgets everything", () => {
  assert.deepEqual(chatReducer(started(), { type: "restart" }), initialChatState());
});

test("name, mobile and optional email checks", () => {
  assert.equal(validateName(" "), "required");
  assert.equal(validateName("A"), "too_short");
  assert.equal(validateName("<b>"), "invalid_chars");
  assert.equal(validateName("Asha Rao"), null);
  assert.equal(normalisePhone("+91 98765-43210"), "9876543210");
  assert.equal(normalisePhone("09876543210"), "9876543210");
  assert.equal(validatePhone("12345"), "invalid");
  assert.equal(validateEmail(""), null);
  assert.equal(validateEmail("asha@example"), "invalid");
  assert.equal(validateEmail("asha@example.com"), null);
});

test("a name is letters only (the shared rule), up to 80 characters", () => {
  assert.equal(validateName("Asha 2"), "invalid_chars");
  assert.equal(validateName("Asha@Rao"), "invalid_chars");
  assert.equal(validateName("आशा राव"), null);
  assert.equal(validateName("Mary-Anne D'Souza Jr."), null);
  assert.equal(validateName("x".repeat(80)), null);
  assert.equal(validateName("x".repeat(81)), "too_long");
  assert.match(chatbot.errors.name.too_long, /80/);
});

test("a mobile number may carry +91, 0091 or a trunk 0, but never an extra digit", () => {
  assert.equal(normalisePhone("0091 98765 43210"), "9876543210");
  assert.equal(normalisePhone("919876543210"), "9876543210");
  assert.equal(normalisePhone("9876543210"), "9876543210");
  assert.equal(normalisePhone("98765432101"), null);
  assert.equal(normalisePhone("5876543210"), null);
  assert.equal(validatePhone(" "), "required");
  assert.equal(validatePhone("98765432101"), "invalid");
});

test("an email over 254 characters is too long, as the API says", () => {
  assert.equal(validateEmail(`${"a".repeat(250)}@b.co`), "too_long");
  assert.equal(validateEmail("asha@@example.com"), "invalid");
});

test("WhatsApp markup and links become parts; links to the store's site become paths", () => {
  const parts = formatWhatsappText("✨ *Authentic* care, _today_. See https://www.kevaayurveda.com/medical-insurance/ or https://wa.me/919071208079.", [
    "kevaayurveda.com",
    "www.kevaayurveda.com",
  ]);
  assert.deepEqual(parts, [
    { kind: "text", text: "✨ " },
    { kind: "bold", text: "Authentic" },
    { kind: "text", text: " care, " },
    { kind: "italic", text: "today" },
    { kind: "text", text: ". See " },
    { kind: "link", text: "https://www.kevaayurveda.com/medical-insurance/", href: "/medical-insurance/" },
    { kind: "text", text: " or " },
    { kind: "link", text: "https://wa.me/919071208079", href: "https://wa.me/919071208079" },
    { kind: "text", text: "." },
  ]);
});

test("typing dots last 400 to 900 ms", () => {
  assert.equal(typingDelayMs(""), 400);
  assert.equal(typingDelayMs("x".repeat(500)), 900);
});

/* ------------------------------------------------- paying for a chat booking */

const offer: ChatOffer = {
  appointmentId: "6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f",
  token: "abc_DEF-123",
  clinicFee: 50000,
  onlineFee: 40000,
  location: "BTM Layout",
  preferredDate: "2026-12-23",
  concern: "Back pain",
};

/** A started chat whose details were just accepted, with the booking offered for payment. */
function offered(): ChatState {
  let s = chatReducer(started(), { type: "send", request: { contact: { name: "Asha", phone: "9876543210" } }, label: "Asha" });
  s = chatReducer(s, {
    type: "received",
    turn: { state: "t2", messages: [{ type: "text", text: "Thank you 🙏" }], reply: { kind: "none" }, offer },
  });
  return s;
}

test("an offer comes with the turn that saved the booking and stays until the visitor chooses", () => {
  let s = offered();
  assert.deepEqual(s.offer, offer);
  // Back to the menu without choosing: the offer is still there for the next end of the chat.
  s = chatReducer(s, { type: "send", request: { input: { replyId: MENU_ID } }, label: "Back to menu" });
  s = chatReducer(s, { type: "received", turn: menuTurn });
  assert.deepEqual(s.offer, offer);
  s = chatReducer(s, { type: "offerChosen", text: "Booked." });
  assert.equal(s.offer, null);
});

test("choosing to pay at the centre adds the confirmation as a bot message", () => {
  const before = offered();
  const s = chatReducer(before, { type: "offerChosen", text: "Your appointment is booked." });
  const last = s.messages[s.messages.length - 1]!;
  assert.equal(s.offer, null);
  assert.equal(last.from, "bot");
  assert.equal(last.from === "bot" && last.type === "text" && last.text, "Your appointment is booked.");
  assert.equal(isSettled(s), false, "the confirmation plays like any other bot message");
  assert.equal(s.saved, true, "the usual end buttons follow");
  // Nothing to choose any more: a second tap changes nothing.
  assert.equal(chatReducer(s, { type: "offerChosen", text: "again" }), s);
});

test("after pay at centre the menu's thank-you follows the confirmation, as bot messages", () => {
  const thanks = [
    { type: "text" as const, text: "🙏 Thank you for sharing the details with Keva Ayurveda!" },
    { type: "text" as const, text: "Thank you! 🙏 See you soon at *Keva Ayurveda* 🌿" },
  ];
  let s = chatReducer(started(), { type: "send", request: { contact: { name: "Asha", phone: "9876543210" } }, label: "Asha" });
  s = chatReducer(s, { type: "received", turn: { state: "t2", messages: [], reply: { kind: "none" }, offer: { ...offer, thanks } } });
  const before = s.messages.length;
  s = chatReducer(s, { type: "offerChosen", text: "Your appointment is booked." });
  const added = s.messages.slice(before);
  assert.deepEqual(
    added.map((m) => (m.from === "bot" && m.type === "text" ? m.text : null)),
    ["Your appointment is booked.", thanks[0]!.text, thanks[1]!.text],
  );
  assert.ok(added.every((m) => m.from === "bot" && !m.settled), "each plays with the typing dots");
});

test("pay at centre never asks how the visitor heard of us: that is the booking success screen's question", () => {
  const s = chatReducer(offered(), { type: "offerChosen", text: "Booked." });
  const texts = s.messages.filter((m) => m.from === "bot").map((m) => (m.type === "text" ? m.text : ""));
  assert.ok(!texts.some((t) => /hear about us/i.test(t)), "no survey question in the chat");
  assert.equal(s.offer, null);
});

test("restart forgets an offer", () => {
  assert.equal(chatReducer(offered(), { type: "restart" }).offer, null);
  assert.equal(initialChatState().offer, null);
});

test("the payment link opens the booking page with the booking's id and token after #", () => {
  assert.equal(payLinkHref(offer), "/book-consultation#pay=6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f.abc_DEF-123");
});

test("the offer card's amounts: the saving is the difference, never below zero", () => {
  assert.deepEqual(offerView(offer), { online: 40000, clinic: 50000, saving: 10000 });
  assert.deepEqual(offerView({ ...offer, onlineFee: 50000 }), { online: 50000, clinic: 50000, saving: 0 });
  assert.deepEqual(offerView({ ...offer, onlineFee: 60000 }), { online: 60000, clinic: 50000, saving: 0 });
});

test("the booking's date reads the way the menu lists its days", () => {
  assert.equal(shortDate("2026-12-23"), "Wed, 23 Dec");
  assert.equal(shortDate("2027-01-04"), "Mon, 04 Jan");
  assert.equal(shortDate("not a date"), "not a date");
});

test("postChat keeps a well-formed offer and drops anything else", async (t) => {
  const reply = (body: unknown) =>
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
  const turn = { state: "t2", messages: [], reply: { kind: "none" } };

  reply({ ...turn, offer });
  assert.deepEqual((await postChat("http://api.test", {})).offer, offer);

  reply({ ...turn, offer: { ...offer, onlineFee: "400" } });
  assert.equal((await postChat("http://api.test", {})).offer, undefined);

  reply(turn);
  assert.equal("offer" in (await postChat("http://api.test", {})), false);
});

test("postChat keeps the offer's thank-you messages it can show and drops malformed ones", async (t) => {
  const reply = (body: unknown) =>
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
  const turn = { state: "t2", messages: [], reply: { kind: "none" } };

  reply({
    ...turn,
    offer: {
      ...offer,
      thanks: [
        { type: "text", text: "Thank you!" },
        { type: "text", text: 5 },
        "junk",
        { type: "image", url: "https://cdn.example/x.jpg" },
        { type: "link", text: "Chat", label: "Open", url: null },
      ],
    },
  });
  assert.deepEqual((await postChat("http://api.test", {})).offer?.thanks, [
    { type: "text", text: "Thank you!" },
    { type: "image", url: "https://cdn.example/x.jpg" },
    { type: "link", text: "Chat", label: "Open", url: null },
  ]);

  // Not a list: the offer stands without a thank-you.
  reply({ ...turn, offer: { ...offer, thanks: "Thank you" } });
  const kept = (await postChat("http://api.test", {})).offer;
  assert.deepEqual(kept, offer);
});

test("pay at centre on a booking already paid says so, instead of asking for the clinic fee", () => {
  const booked = chatbot.offer.booked("BTM Layout", "Wed, 23 Dec", formatInr(50000));
  assert.equal(payAtCentreReply(offer, "paid"), chatbot.offer.alreadyPaid);
  assert.equal(payAtCentreReply(offer, "marked"), booked);
  assert.equal(payAtCentreReply(offer, "already"), booked);
  // An API from before this answer existed: the booked message, as before.
  assert.equal(payAtCentreReply(offer, undefined), booked);
});

test("a booking saved with no payment offer asks nothing more in the chat, even when the API sends ask", () => {
  let s = chatReducer(started(), { type: "send", request: { contact: { name: "Asha", phone: "9876543210" } }, label: "Asha" });
  const ask = { appointmentId: offer.appointmentId, token: offer.token };
  s = chatReducer(s, {
    type: "received",
    turn: { state: "t2", messages: [{ type: "text", text: "Thank you 🙏" }], reply: { kind: "none" }, ask },
  });
  const texts = s.messages.filter((m) => m.from === "bot").map((m) => (m.type === "text" ? m.text : ""));
  assert.equal(texts[texts.length - 1], "Thank you 🙏");
  assert.ok(!texts.some((t) => /hear about us/i.test(t)));
});

test("postChat keeps a well-formed ask and drops a malformed one", async (t) => {
  const reply = (body: unknown) =>
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
  const turn = { state: "t2", messages: [], reply: { kind: "none" } };
  reply({ ...turn, ask: { appointmentId: "a1", token: "t1" } });
  assert.deepEqual((await postChat("http://api.test", {})).ask, { appointmentId: "a1", token: "t1" });
  reply({ ...turn, ask: { appointmentId: 5 } });
  assert.equal("ask" in (await postChat("http://api.test", {})), false);
});
