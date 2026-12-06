import assert from "node:assert/strict";
import { test } from "node:test";
import { chatBranches, chatbot, chatEnquiryOptions } from "../content/chatbot";
import {
  appointmentRequest,
  chatReducer,
  dateBounds,
  dateLabel,
  initialChatState,
  isSettled,
  istToday,
  LOCATION_MAX,
  nextStep,
  normalisePhone,
  refusedFields,
  splitWords,
  typingDelayMs,
  validateDate,
  validateEmail,
  validateName,
  validatePhone,
  wordRevealMs,
  type ChatAction,
  type ChatState,
} from "./chatbot";

// Run: apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts   (from the repo root)

const script = chatbot.messages;
const run = (state: ChatState, ...actions: ChatAction[]) => actions.reduce((s, a) => chatReducer(script, s, a), state);
const last = (state: ChatState) => state.messages[state.messages.length - 1]!;

const answers: ChatAction[] = [
  { type: "answer", step: "enquiry", value: "consultation", label: "Consultation" },
  { type: "answer", step: "branch", value: "Marathahalli", label: "Marathahalli" },
  { type: "answer", step: "date", value: "2026-12-16", label: "Wed 16 Dec" },
  { type: "answer", step: "name", value: "Asha Rao", label: "Asha Rao" },
  { type: "answer", step: "phone", value: "9876543210", label: "98765 43210" },
  { type: "answer", step: "email", value: "", label: "Skip" },
];

/* ------------------------------------------------------------------ dates */

test("today is taken in India, not in UTC or the visitor's zone", () => {
  // 18:29 UTC is 23:59 IST the same day; 18:30 UTC is midnight IST the next day.
  assert.equal(istToday(new Date("2026-12-06T18:29:59Z")), "2026-12-06");
  assert.equal(istToday(new Date("2026-12-06T18:30:00Z")), "2026-12-07");
  assert.equal(istToday(new Date("2026-12-06T00:00:00Z")), "2026-12-06");
});

test("date labels read as weekday, day, month, across a year end", () => {
  assert.equal(dateLabel("2026-12-16"), "Wed 16 Dec");
  assert.equal(dateLabel("2027-01-01"), "Fri 1 Jan");
  assert.equal(dateLabel("not-a-date"), "not-a-date");
});

test("date window: 7 to 60 days after today in India, both included", () => {
  const now = new Date("2026-12-06T06:00:00Z"); // Sunday 6 Dec, 11:30 IST
  assert.deepEqual(dateBounds(now), { min: "2026-12-13", max: "2027-02-04" });
  assert.equal(validateDate("2026-12-13", now), null);
  assert.equal(validateDate("2027-02-04", now), null);
  assert.equal(validateDate("2026-12-12", now), "out_of_range");
  assert.equal(validateDate("2026-12-06", now), "out_of_range");
  assert.equal(validateDate("2027-02-05", now), "out_of_range");
  assert.equal(validateDate("", now), "required");
  assert.equal(validateDate("2026-12-32", now), "out_of_range");
  assert.equal(validateDate("16/12/2026", now), "out_of_range");
});

test("the date window moves at midnight in India, not in UTC", () => {
  assert.equal(dateBounds(new Date("2026-12-06T18:29:59Z")).min, "2026-12-13");
  assert.equal(dateBounds(new Date("2026-12-06T18:30:00Z")).min, "2026-12-14");
});

/* ------------------------------------------------------------- validation */

test("mobile: the three accepted forms, with spaces or dashes, reduce to 10 digits", () => {
  for (const ok of ["9876543210", "09876543210", "+919876543210", "+91 98765 43210", "98765-43210", " 6000000000 "]) {
    assert.equal(normalisePhone(ok)?.length, 10, ok);
    assert.equal(validatePhone(ok), null, ok);
  }
  assert.equal(normalisePhone("+91 98765 43210"), "9876543210");
  assert.equal(normalisePhone("09876543210"), "9876543210");
});

test("mobile: refused numbers", () => {
  for (const bad of ["5876543210", "987654321", "98765432101", "919876543210", "+929876543210", "98765abcde", "0987654321"]) {
    assert.equal(validatePhone(bad), "invalid", bad);
  }
  assert.equal(validatePhone("   "), "required");
});

test("name: 2 to 60 characters after trimming, no angle brackets", () => {
  assert.equal(validateName("Asha Rao"), null);
  assert.equal(validateName("  Om  "), null);
  assert.equal(validateName(""), "required");
  assert.equal(validateName("  "), "required");
  assert.equal(validateName("A"), "too_short");
  assert.equal(validateName("a".repeat(60)), null);
  assert.equal(validateName("a".repeat(61)), "too_long");
  assert.equal(validateName("<b>Asha</b>"), "invalid_chars");
});

test("email: checked only when one is typed", () => {
  assert.equal(validateEmail("asha@example.com"), null);
  assert.equal(validateEmail("  Asha.Rao+keva@mail.example.co.in "), null);
  assert.equal(validateEmail(""), "required");
  for (const bad of ["asha", "asha@", "asha@example", "@example.com", "a b@example.com", "asha@@example.com", "asha@example..com"]) {
    assert.equal(validateEmail(bad), "invalid", bad);
  }
  assert.equal(validateEmail(`${"a".repeat(250)}@example.com`), "too_long");
});

/* ---------------------------------------------------------------- content */

test("the ten centres fit the API's location limit and are not repeated", () => {
  assert.equal(chatBranches.length, 10);
  for (const branch of chatBranches) assert.ok(branch.length >= 2 && branch.length <= LOCATION_MAX, branch);
  assert.equal(new Set(chatBranches).size, chatBranches.length);
});

test("the four opening options, in the plan's order", () => {
  assert.deepEqual(
    chatEnquiryOptions.map((o) => o.label),
    ["Consultation", "Treatment", "Order Medicine Online", "General Enquiry"],
  );
});

test("the consent line is the agreed wording", () => {
  assert.equal(chatbot.consent, "By sharing your number you agree that Keva Ayurveda may contact you about this request.");
});

/* ------------------------------------------------------------- typing feel */

test("typing delay grows with length and stays between 400 and 900 ms", () => {
  assert.equal(typingDelayMs("Hi"), 400);
  assert.equal(typingDelayMs("x".repeat(500)), 900);
  assert.ok(typingDelayMs("x".repeat(60)) > typingDelayMs("x".repeat(30)));
});

test("a message is revealed in about 1.1 s at most, however long it is", () => {
  for (const text of Object.values({ ...script.prompts, a: script.greeting, b: script.done, c: script.failed })) {
    const words = splitWords(text).length;
    assert.ok(words * wordRevealMs(words) <= 1100, text);
  }
  assert.equal(wordRevealMs(3), 55);
  assert.equal(wordRevealMs(0), 55);
});

/* ------------------------------------------------------------ step machine */

test("starts with the greeting, waiting for its typing effect", () => {
  const state = initialChatState(script);
  assert.equal(state.step, "enquiry");
  assert.deepEqual(state.messages, [{ id: 1, from: "bot", text: script.greeting, settled: false }]);
  assert.equal(isSettled(state), false);
  assert.equal(isSettled(run(state, { type: "settle", id: 1 })), true);
});

test("Order Medicine Online: a short reply, nothing collected", () => {
  const state = run(initialChatState(script), { type: "answer", step: "enquiry", value: "shop", label: "Order Medicine Online" });
  assert.equal(state.step, "shop");
  assert.deepEqual(state.answers, {});
  assert.deepEqual(
    state.messages.slice(1).map((m) => [m.from, m.text]),
    [
      ["user", "Order Medicine Online"],
      ["bot", script.shop],
    ],
  );
});

test("the full path: branch, date, name, mobile, email, then submitting", () => {
  let state = initialChatState(script);
  const steps: string[] = [];
  for (const action of answers) {
    state = run(state, action);
    steps.push(state.step);
  }
  assert.deepEqual(steps, ["branch", "date", "name", "phone", "email", "submitting"]);
  assert.deepEqual(state.answers, {
    enquiry: "consultation",
    branch: "Marathahalli",
    date: "2026-12-16",
    name: "Asha Rao",
    phone: "9876543210",
    email: "",
  });
  // The mobile prompt greets the visitor by name; no bot line is added while saving.
  assert.ok(state.messages.some((m) => m.from === "bot" && m.text.startsWith("Thank you, Asha Rao.")));
  assert.ok(state.messages.some((m) => m.from === "user" && m.text === "Wed 16 Dec"));
  assert.equal(last(state).from, "user");
});

test("an answer for a step that is not the current one is ignored (double click)", () => {
  const state = run(initialChatState(script), answers[0]!);
  assert.equal(run(state, answers[0]!), state);
  assert.equal(run(state, answers[3]!), state);
});

test("saved: thank-you with the name, and no reference number", () => {
  const state = run(initialChatState(script), ...answers, { type: "saved" });
  assert.equal(state.step, "done");
  assert.match(last(state).text, /Asha Rao/);
  assert.doesNotMatch(last(state).text, /[{}]|reference/i);
});

test("save failed with nothing to correct: answers kept, retry goes back to submitting", () => {
  const submitting = run(initialChatState(script), ...answers);
  const cases: (string[] | null | undefined)[] = [undefined, null, [], ["body"], ["website"]];
  for (const fields of cases) {
    const failed = run(submitting, { type: "save_failed", fields });
    assert.equal(failed.step, "failed");
    assert.deepEqual(failed.answers, submitting.answers);
    assert.equal(last(failed).text, script.failed);
    const retried = run(failed, { type: "retry" });
    assert.equal(retried.step, "submitting");
    assert.equal(retried.messages.length, failed.messages.length);
  }
});

test("a field the server refuses sends the visitor back to that step, then straight to saving", () => {
  const submitting = run(initialChatState(script), ...answers);
  const refused = run(submitting, { type: "save_failed", fields: ["phone"] });
  assert.equal(refused.step, "phone");
  assert.deepEqual(refused.fieldErrors, { phone: true });
  assert.equal(last(refused).text, script.recheck.phone);
  assert.equal(refused.answers.name, "Asha Rao");

  const fixed = run(refused, { type: "answer", step: "phone", value: "9123456780", label: "91234 56780" });
  assert.equal(fixed.step, "submitting");
  assert.deepEqual(fixed.fieldErrors, {});
  assert.equal(fixed.answers.phone, "9123456780");
  assert.equal(fixed.answers.email, "");
});

test("each field name the API can refuse maps to its own step", () => {
  const submitting = run(initialChatState(script), ...answers);
  const expected = { topic: "enquiry", location: "branch", preferredDate: "date", name: "name", phone: "phone", email: "email" };
  for (const [field, step] of Object.entries(expected)) {
    const refused = run(submitting, { type: "save_failed", fields: [field] });
    assert.equal(refused.step, step, field);
    assert.ok(chatbot.refused[step as keyof typeof chatbot.refused], field);
  }
});

test("two refused fields are asked for in flow order", () => {
  const submitting = run(initialChatState(script), ...answers);
  const refused = run(submitting, { type: "save_failed", fields: ["email", "preferredDate"] });
  assert.equal(refused.step, "date");
  assert.equal(refused.answers.date, "2026-12-16");
  const afterDate = run(refused, { type: "answer", step: "date", value: "2026-12-17", label: "Thu 17 Dec" });
  assert.equal(afterDate.step, "email");
  assert.equal(afterDate.answers.date, "2026-12-17");
  assert.equal(last(afterDate).text, script.recheck.email);
  assert.equal(run(afterDate, { type: "answer", step: "email", value: "", label: "Skip" }).step, "submitting");
});

test("results that arrive when nothing is being saved are ignored", () => {
  const state = run(initialChatState(script), answers[0]!);
  assert.equal(run(state, { type: "saved" }), state);
  assert.equal(run(state, { type: "save_failed" }), state);
  assert.equal(run(state, { type: "retry" }), state);
});

test("restart clears every answer", () => {
  const done = run(initialChatState(script), ...answers, { type: "saved" });
  assert.deepEqual(run(done, { type: "restart" }), initialChatState(script));
});

test("nextStep: first unanswered step; a skipped email counts as answered", () => {
  assert.equal(nextStep({ answers: {}, fieldErrors: {} }), "enquiry");
  assert.equal(nextStep({ answers: { enquiry: "treatment", branch: "Mysore" }, fieldErrors: {} }), "date");
  const all = { enquiry: "treatment", branch: "Mysore", date: "2026-12-16", name: "Om", phone: "9876543210" };
  assert.equal(nextStep({ answers: all, fieldErrors: {} }), "email");
  assert.equal(nextStep({ answers: { ...all, email: "" }, fieldErrors: {} }), "submitting");
});

/* ------------------------------------------------------------- the request */

test("the request: source, kind, topic and location, and nothing the endpoint would refuse", () => {
  const state = run(initialChatState(script), ...answers);
  assert.deepEqual(appointmentRequest(state.answers, "Consultation"), {
    source: "chatbot",
    kind: "appointment",
    topic: "Consultation",
    location: "Marathahalli",
    preferredDate: "2026-12-16",
    name: "Asha Rao",
    phone: "9876543210",
  });
});

test("the request: a general enquiry is an enquiry, treatment an appointment; a given email is sent", () => {
  const base = { branch: "Mysore", date: "2026-12-16", name: "  Om  ", phone: "9876543210" };
  const enquiry = appointmentRequest({ ...base, enquiry: "general_enquiry", email: " om@example.com " }, "General Enquiry");
  assert.equal(enquiry.kind, "enquiry");
  assert.equal(enquiry.topic, "General Enquiry");
  assert.equal(enquiry.email, "om@example.com");
  assert.equal(enquiry.name, "Om");
  assert.equal(appointmentRequest({ ...base, enquiry: "treatment", email: "" }, "Treatment").kind, "appointment");
  assert.equal("email" in appointmentRequest({ ...base, enquiry: "treatment", email: "" }, "Treatment"), false);
});

test("the topics sent are the three option labels", () => {
  assert.deepEqual(
    chatEnquiryOptions.filter((o) => o.value !== "shop").map((o) => o.label),
    ["Consultation", "Treatment", "General Enquiry"],
  );
});

test("refused fields: only a 400 that lists field names", () => {
  assert.deepEqual(refusedFields({ status: 400, body: { error: "invalid", fields: ["phone", "email"] } }), ["phone", "email"]);
  assert.equal(refusedFields({ status: 400, body: { error: "invalid" } }), null);
  assert.equal(refusedFields({ status: 400, body: { fields: [] } }), null);
  assert.equal(refusedFields({ status: 404, body: { error: "not_found" } }), null);
  assert.equal(refusedFields({ status: 500, body: { fields: ["phone"] } }), null);
  assert.equal(refusedFields(new TypeError("Failed to fetch")), null);
  assert.equal(refusedFields(null), null);
});
