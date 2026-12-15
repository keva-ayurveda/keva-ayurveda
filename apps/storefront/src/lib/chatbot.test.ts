import assert from "node:assert/strict";
import { test } from "node:test";
import { chatbot } from "../content/chatbot";
import {
  chatReducer,
  formatWhatsappText,
  initialChatState,
  isSettled,
  MENU_ID,
  normalisePhone,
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
