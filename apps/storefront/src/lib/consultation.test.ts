import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { consultationCopy } from "../content/consultation";
import { branches, clinicNameFor, clinics, footerBranches } from "../content/branches";
import { bookingHref } from "../content/site";
import { ONLINE_LOCATION } from "../content/consultation";
import {
  CONFIG_TIMEOUT_MS,
  configMode,
  dateBounds,
  emailCopyShown,
  feeViewFor,
  formatBookingDate,
  linkFailure,
  linkThanks,
  loadConfig,
  matchClinic,
  parsePayLink,
  valuesFromLink,
  payFailure,
  placementFrom,
  primaryLabel,
  toConsultationInput,
  validateConsultation,
  verifyFailure,
  whatsappHref,
  type ConsultationValues,
  type PaymentArea,
} from "./consultation";

// 10:00 India time on 19 Dec 2026.
const NOW = new Date("2026-12-19T04:30:00Z");

const valid: ConsultationValues = {
  name: "Asha Rao",
  phone: "9876543210",
  email: "",
  visitType: "new",
  concern: "Skin Care",
  location: "Bangalore - BTM Layout",
  preferredDate: "2026-12-22",
};

test("validateConsultation: a complete form has no errors, and an empty email is fine", () => {
  assert.deepEqual(validateConsultation(valid, NOW), {});
});

test("validateConsultation: every missing required field is named", () => {
  const errors = validateConsultation(
    { ...valid, name: " ", phone: "", visitType: "", concern: "", location: "", preferredDate: "" },
    NOW,
  );
  assert.deepEqual(Object.keys(errors).sort(), ["concern", "location", "name", "phone", "preferredDate", "visitType"]);
  for (const message of Object.values(errors)) assert.ok(message.length > 0);
});

test("validateConsultation: the number is the bare 10 digits of an Indian mobile, starting 6 to 9", () => {
  for (const phone of ["9876543210", "6000000000"]) {
    assert.equal(validateConsultation({ ...valid, phone }, NOW).phone, undefined, phone);
  }
  for (const phone of ["", "12345", "987654321", "98765432101", "5876543210", "98765 43210", "+919876543210"]) {
    assert.equal(validateConsultation({ ...valid, phone }, NOW).phone, consultationCopy.errors.phone, phone);
  }
});

test("validateConsultation: a malformed email fails, optional text has length limits", () => {
  assert.ok(validateConsultation({ ...valid, email: "asha@" }, NOW).email);
  assert.equal(validateConsultation({ ...valid, email: "asha@example.com" }, NOW).email, undefined);
  // the shared cap of 254 characters, as the API applies it
  assert.equal(validateConsultation({ ...valid, email: `${"a".repeat(250)}@b.co` }, NOW).email, consultationCopy.errors.email);
  assert.equal(validateConsultation({ ...valid, name: "x".repeat(81) }, NOW).name, consultationCopy.errors.nameLong);
});

test("validateConsultation: a name is letters only (any script), with the few marks names carry", () => {
  const e = consultationCopy.errors;
  for (const name of ["Asha Rao", "आशा राव", "Mary-Anne D'Souza Jr."]) {
    assert.equal(validateConsultation({ ...valid, name }, NOW).name, undefined, name);
  }
  assert.equal(validateConsultation({ ...valid, name: "Asha 2" }, NOW).name, e.nameLetters);
  assert.equal(validateConsultation({ ...valid, name: "A" }, NOW).name, e.nameLetters);
  assert.equal(validateConsultation({ ...valid, name: "<b>Asha</b>" }, NOW).name, e.nameLetters);
  assert.equal(validateConsultation({ ...valid, name: " " }, NOW).name, e.name);
});

test("validateConsultation: the date must be today to 5 days ahead, India time", () => {
  assert.equal(validateConsultation({ ...valid, preferredDate: "2026-12-19" }, NOW).preferredDate, undefined);
  assert.equal(validateConsultation({ ...valid, preferredDate: "2026-12-24" }, NOW).preferredDate, undefined);
  assert.ok(validateConsultation({ ...valid, preferredDate: "2026-12-25" }, NOW).preferredDate);
  assert.ok(validateConsultation({ ...valid, preferredDate: "2026-12-18" }, NOW).preferredDate);
  assert.ok(validateConsultation({ ...valid, preferredDate: "2026-02-30" }, NOW).preferredDate);
});

test("validateConsultation: visit type must be one of the two", () => {
  assert.ok(validateConsultation({ ...valid, visitType: "other" }, NOW).visitType);
  assert.equal(validateConsultation({ ...valid, visitType: "followup" }, NOW).visitType, undefined);
});

test("dateBounds: 23:59 India time is still that day, 00:01 is the next", () => {
  // 23:59 IST on 19 Dec = 18:29 UTC on 19 Dec.
  assert.deepEqual(dateBounds(new Date("2026-12-19T18:29:00Z")), { min: "2026-12-19", max: "2026-12-24" });
  // 00:01 IST on 20 Dec = 18:31 UTC on 19 Dec.
  assert.deepEqual(dateBounds(new Date("2026-12-19T18:31:00Z")), { min: "2026-12-20", max: "2026-12-25" });
});

test("toConsultationInput: trims, drops an empty email, carries the WhatsApp choice and the empty honeypot", () => {
  assert.deepEqual(toConsultationInput({ ...valid, name: " Asha Rao " }), {
    name: "Asha Rao",
    phone: "+919876543210",
    visitType: "new",
    concern: "Skin Care",
    location: "Bangalore - BTM Layout",
    preferredDate: "2026-12-22",
    whatsappUpdates: true,
    contactConsent: true,
    website: "",
  });
  const input = toConsultationInput({ ...valid, email: " asha@example.com " }, "", false, false);
  assert.equal(input.email, "asha@example.com");
  assert.equal(input.whatsappUpdates, false);
  assert.equal(input.contactConsent, false);
});

test("whatsappHref: name, phone, clinic and date only, never the concern", () => {
  const href = whatsappHref(valid, "918050080058");
  assert.ok(href.startsWith("https://api.whatsapp.com/send?phone=918050080058&text="));
  const text = decodeURIComponent(href.split("text=")[1]!);
  for (const part of ["Asha Rao", "+919876543210", "Bangalore - BTM Layout", "22 Dec 2026"]) assert.ok(text.includes(part), part);
  for (const part of ["Skin Care", "new"]) assert.ok(!text.includes(part), part);
});

test("placementFrom: accepted only when it matches the placement shape", () => {
  assert.equal(placementFrom("?from=hero-banner"), "hero-banner");
  assert.equal(placementFrom("from=footer&x=1"), "footer");
  assert.equal(placementFrom(""), null);
  assert.equal(placementFrom("?from=Hero"), null);
  assert.equal(placementFrom("?from=" + "a".repeat(41)), null);
  assert.equal(placementFrom("?from=skin%20care"), null);
});

test("formatBookingDate: ISO date to 22 Dec 2026", () => {
  assert.equal(formatBookingDate("2026-12-22"), "22 Dec 2026");
  assert.equal(formatBookingDate("2027-01-05"), "5 Jan 2027");
});

const area: PaymentArea = {
  loading: false,
  fees: { clinicFee: 50000, onlineFee: 40000 },
  paymentOff: false,
  session: null,
  stopped: false,
  busy: null,
};
// The fee was 400 when the page loaded; the order was made after the admin changed it to 350.
const session = { appointmentId: "a", token: "t", amount: 35000 };

test("feeViewFor: space held while loading, fees when payment is on, nothing when it is off", () => {
  assert.deepEqual(feeViewFor({ ...area, loading: true, fees: null }), { kind: "loading" });
  assert.deepEqual(feeViewFor(area), { kind: "fees", clinicFee: 50000, onlineFee: 40000 });
  assert.equal(feeViewFor({ ...area, fees: null }), null);
  assert.equal(feeViewFor({ ...area, paymentOff: true }), null);
});

test("feeViewFor: once an order exists it shows the order's amount, not the fee read earlier", () => {
  assert.deepEqual(feeViewFor({ ...area, session }), { kind: "order", amount: 35000 });
  assert.equal(feeViewFor({ ...area, session, stopped: true }), null);
});

test("primaryLabel: Pay with the fee, Book now when payment is off", () => {
  assert.equal(primaryLabel(area), "Pay ₹400 now");
  assert.equal(primaryLabel({ ...area, fees: null }), "Book now");
  assert.equal(primaryLabel({ ...area, paymentOff: true }), "Book now");
});

test("primaryLabel: after pay the amount is the order's own, never the earlier fee", () => {
  assert.equal(primaryLabel({ ...area, session }), "Try again: pay ₹350");
  assert.equal(primaryLabel({ ...area, session, stopped: true }), "Book without paying");
});

test("primaryLabel: releasing an order is the second button's work, so the primary keeps its label; once payment is stopped it is the only button and says so", () => {
  assert.equal(primaryLabel({ ...area, session, busy: "release" }), "Try again: pay ₹350");
  assert.equal(primaryLabel({ ...area, session, stopped: true, busy: "release" }), "Sending…");
});

test("primaryLabel: labelled while sending", () => {
  assert.equal(primaryLabel({ ...area, busy: "pay" }), "Opening payment…");
  assert.equal(primaryLabel({ ...area, session, busy: "verify" }), "Confirming payment…");
  assert.equal(primaryLabel({ ...area, busy: "book" }), "Sending…");
  assert.equal(primaryLabel({ ...area, session, stopped: true, busy: "release" }), "Sending…");
});

// ---- config: only a 404 means WhatsApp (final review Minor 1 and 2) ----

const cfg = { bookingEnabled: true, paymentEnabled: true, clinicFee: 50000, onlineFee: 40000 };

test("configMode: an answer with booking on is ready; booking off is WhatsApp", () => {
  assert.equal(configMode({ kind: "ok", config: cfg }), "ready");
  assert.equal(configMode({ kind: "ok", config: { ...cfg, bookingEnabled: false } }), "whatsapp");
});
test("configMode: only a 404 (bookings switched off) gives WhatsApp mode", () => {
  assert.equal(configMode({ kind: "failed", status: 404 }), "whatsapp");
});
test("configMode: a timeout, no answer, 429 or 5xx is booking on, payment off", () => {
  assert.equal(configMode({ kind: "timeout" }), "book_only");
  assert.equal(configMode({ kind: "failed" }), "book_only");
  assert.equal(configMode({ kind: "failed", status: 429 }), "book_only");
  assert.equal(configMode({ kind: "failed", status: 500 }), "book_only");
  assert.equal(configMode({ kind: "failed", status: 502 }), "book_only");
  assert.equal(configMode({ kind: "failed", status: 503 }), "book_only");
});

test("loadConfig: the answer, the failure's status, or a timeout", async () => {
  assert.equal(CONFIG_TIMEOUT_MS, 8000);
  assert.deepEqual(await loadConfig(() => Promise.resolve(cfg), 50), { kind: "ok", config: cfg });
  const err = Object.assign(new Error("not_found"), { status: 404 });
  assert.deepEqual(await loadConfig(() => Promise.reject(err), 50), { kind: "failed", status: 404 });
  assert.deepEqual(await loadConfig(() => Promise.reject(new TypeError("fetch failed")), 50), { kind: "failed" });
  assert.deepEqual(await loadConfig(() => new Promise(() => {}), 20), { kind: "timeout" });
});

// ---- What a refused pay or verify means for the page (final review F4) ----

test("payFailure: rate limited, whatever else", () => {
  assert.deepEqual(payFailure({ status: 429 }, false), { kind: "rate_limited" });
  assert.deepEqual(payFailure({ status: 429 }, true), { kind: "rate_limited" });
});
test("payFailure: a 400 naming form fields shows them; unknown fields do not", () => {
  assert.deepEqual(payFailure({ status: 400, body: { error: "invalid", fields: ["phone", "bogus"] } }, false), {
    kind: "fields",
    fields: ["phone"],
  });
  assert.deepEqual(payFailure({ status: 400, body: { error: "invalid", fields: ["token"] } }, true), { kind: "stopped" });
  assert.deepEqual(payFailure({ status: 400, body: { error: "invalid" } }, false), { kind: "payment_off" });
});
test("payFailure: no answer: try again with a saved booking, WhatsApp without one", () => {
  assert.deepEqual(payFailure({}, true), { kind: "offline_retry" });
  assert.deepEqual(payFailure({}, false), { kind: "offline_whatsapp" });
});
test("payFailure: a refunded booking asks to book again", () => {
  assert.deepEqual(payFailure({ status: 409, body: { error: "refunded" } }, true), { kind: "refunded" });
});
test("payFailure: with a saved booking, any other refusal (502 lookup failed, 404, mismatch) offers only Book without paying", () => {
  assert.deepEqual(payFailure({ status: 502, body: { error: "payment_unavailable" } }, true), { kind: "stopped" });
  assert.deepEqual(payFailure({ status: 404, body: { error: "not_found" } }, true), { kind: "stopped" });
  assert.deepEqual(payFailure({ status: 409, body: { error: "mismatch" } }, true), { kind: "stopped" });
});
test("payFailure: without a saved booking (nothing saved), any other refusal turns payment off and offers Book now", () => {
  assert.deepEqual(payFailure({ status: 502, body: { error: "payment_unavailable" } }, false), { kind: "payment_off" });
  assert.deepEqual(payFailure({ status: 404 }, false), { kind: "payment_off" });
  assert.deepEqual(payFailure({ status: 409, body: { error: "fees_not_set" } }, false), { kind: "payment_off" });
});

test("verifyFailure: a refused signature, unknown order or amount mismatch is for staff to check", () => {
  assert.equal(verifyFailure({ status: 400, body: { error: "invalid_signature" } }), "check");
  assert.equal(verifyFailure({ status: 404 }), "check");
  assert.equal(verifyFailure({ status: 409, body: { error: "mismatch" } }), "check");
});
test("verifyFailure: offline, rate limited, gateway down or not yet captured is received, confirming", () => {
  assert.equal(verifyFailure({}), "confirming");
  assert.equal(verifyFailure({ status: 429 }), "confirming");
  assert.equal(verifyFailure({ status: 502 }), "confirming");
  assert.equal(verifyFailure({ status: 409, body: { error: "not_captured" } }), "confirming");
});

// ---- Done screen: the email line (final review Minor 8) ----

test("emailCopyShown: only with an email and a booking the server confirmed", () => {
  assert.equal(emailCopyShown({ email: "a@b.in", confirmed: true }), true);
  assert.equal(emailCopyShown({ email: "  ", confirmed: true }), false);
  assert.equal(emailCopyShown({ email: "", confirmed: true }), false);
  assert.equal(emailCopyShown({ email: "a@b.in", confirmed: false }), false);
});

// ---- Every enquiry-form trigger goes to the page ----

const SRC = join(__dirname, "..");

/** Every .ts / .tsx file under apps/storefront/src except tests, as [path from src, text]. */
function sourceFiles(dir = SRC): [string, string][] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e): [string, string][] => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return /(?<!\.test)\.tsx?$/.test(e.name) ? [[relative(SRC, path), readFileSync(path, "utf8")]] : [];
  });
}

test("bookingHref is the Book your consultation page", () => {
  assert.equal(bookingHref, "/book-consultation");
});

test("nothing opens the old enquiry form: no BookForm import, no useBooking().open", () => {
  const offenders = sourceFiles()
    .filter(([, text]) => /from\s+["'][^"']*\/book-form["']/.test(text) || /useBooking\(\)\.open|\{[^}]*\bopen\b[^}]*\}\s*=\s*useBooking\(\)/.test(text))
    .map(([path]) => path);
  assert.deepEqual(offenders, []);
});

// ---- A chat booking's payment link (#pay=<id>.<token>) ----

const LINK_ID = "11111111-2222-4333-8444-555555555555";
const LINK_TOKEN = "abcDEF123_-xyz";
const PAGE_CLINICS = clinics.filter((c) => c.name !== ONLINE_LOCATION).map((c) => c.name);

test("parsePayLink: the booking id and token after #pay=, nothing else", () => {
  assert.deepEqual(parsePayLink(`#pay=${LINK_ID}.${LINK_TOKEN}`), { appointmentId: LINK_ID, token: LINK_TOKEN });
  assert.equal(parsePayLink(""), null);
  assert.equal(parsePayLink("#pay=abc"), null);
  assert.equal(parsePayLink(`#pay=${LINK_ID}`), null);
  assert.equal(parsePayLink(`#pay=${LINK_ID}.`), null);
  assert.equal(parsePayLink("#other=1"), null);
  assert.equal(parsePayLink(`#pay=${LINK_ID}.${"a".repeat(129)}`), null);
});

test("matchClinic: the chat's centre names find the page's clinic, an unknown one is kept", () => {
  assert.deepEqual(matchClinic("Bangalore - BTM Layout", PAGE_CLINICS), { value: "BTM Layout - Bangalore", extra: false });
  assert.deepEqual(matchClinic("BTM Layout - Bangalore", PAGE_CLINICS), { value: "BTM Layout - Bangalore", extra: false });
  assert.deepEqual(matchClinic("BTM Layout", PAGE_CLINICS), { value: "BTM Layout - Bangalore", extra: false });
  assert.deepEqual(matchClinic("Whitefield", PAGE_CLINICS), { value: "Whitefield / ITPL - Bangalore", extra: false });
  assert.deepEqual(matchClinic("Mysore", PAGE_CLINICS), { value: "Mysore - Karnataka", extra: false });
  assert.deepEqual(matchClinic(clinicNameFor("Hesarghatta"), PAGE_CLINICS), { value: "Hesaraghatta - Bangalore", extra: false });
  assert.deepEqual(matchClinic("Koramangala", PAGE_CLINICS), { value: "Koramangala", extra: true });
  assert.deepEqual(matchClinic("", PAGE_CLINICS), { value: "", extra: false });
});

test("valuesFromLink: fills the form; a concern the page does not list is left to choose", () => {
  const details = {
    name: "Asha Rao",
    phone: "9876543210",
    email: "",
    visitType: "new" as const,
    concern: "Skin Care",
    location: "Hesarghatta",
    preferredDate: "2026-12-23",
  };
  assert.deepEqual(valuesFromLink(details, PAGE_CLINICS), {
    values: {
      name: "Asha Rao",
      phone: "9876543210",
      email: "",
      visitType: "new",
      concern: "Skin Care",
      location: "Hesarghatta",
      preferredDate: "2026-12-23",
    },
    extraClinic: "Hesarghatta",
  });
  const other = valuesFromLink({ ...details, concern: "Migraine", location: "BTM Layout" }, PAGE_CLINICS);
  assert.equal(other.values.concern, "");
  assert.equal(other.values.location, "BTM Layout - Bangalore");
  assert.equal(other.extraClinic, null);
});

test("linkFailure: only a link the API does not know is invalid; an outage keeps the booking to try again", () => {
  assert.equal(linkFailure(410), "expired");
  assert.equal(linkFailure(404), "invalid");
  assert.equal(linkFailure(400), "invalid");
  // Offline, timed out, rate-limited or the API down: the chat booking still exists, so no second one.
  for (const status of [undefined, 0, 429, 500, 502, 503, 504]) assert.equal(linkFailure(status), "retry");
});

test("linkThanks: the menu's thank-you texts from the link's answer; anything else is dropped", () => {
  assert.deepEqual(linkThanks({ thanks: ["Thank you!", "  ", 5, "See you soon"] }), ["Thank you!", "See you soon"]);
  assert.deepEqual(linkThanks({ thanks: "Thank you" }), []);
  assert.deepEqual(linkThanks({}), []);
  assert.deepEqual(linkThanks(null), []);
});

test("heard: the site offers the same four answers WhatsApp's menu does, in the same order", () => {
  const menu = JSON.parse(readFileSync(join(process.cwd(), "../../brand/whatsapp/flow.json"), "utf8")) as {
    nodes: Record<string, { prompt?: { options: { title: string }[] } }>;
  };
  const titles = menu.nodes.consult_heard!.prompt!.options.map((o) => o.title);
  assert.deepEqual([...consultationCopy.heard.options], titles);
});

// ---- One branch list (content/branches.ts) behind the forms and the footer ----

test("branches: every bookable branch is in the forms, every branch with a map link is in the footer, and no name repeats", () => {
  const names = clinics.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(new Set(branches.map((b) => b.id)).size, branches.length);
  for (const b of branches) {
    assert.equal(names.includes(b.label), b.booking, b.label);
    assert.equal(footerBranches.some((f) => f.name === b.label), !!(b.mapsUrl || b.mapsQuery), b.label);
  }
  for (const wanted of ["Nagpur - Maharashtra", "Hesaraghatta - Bangalore"]) {
    assert.ok(names.includes(wanted), wanted);
    assert.ok(footerBranches.some((f) => f.name === wanted), wanted);
  }
  assert.equal(names.at(-1), ONLINE_LOCATION);
});

test("the chat and WhatsApp menu offers every bookable branch, for a consultation and for a treatment", () => {
  type Option = { id: string; title: string; next?: string };
  type Node = { prompt?: { options?: Option[] } };
  const menu = JSON.parse(readFileSync(join(process.cwd(), "../../brand/whatsapp/flow.json"), "utf8")) as { nodes: Record<string, Node> };
  const optionsOf = (id: string) => menu.nodes[id]?.prompt?.options ?? [];
  // a centre list may continue in a second list (WhatsApp allows ten rows): follow options that lead to another centre list
  const centres = (id: string): string[] =>
    optionsOf(id).flatMap((o) => (o.next && /_centre/.test(o.next) ? centres(o.next) : [o.title]));
  const labels = branches.filter((b) => b.booking).map((b) => b.label);
  const lists = Object.keys(menu.nodes).filter((id) => /^(consult|treatment)_centre(_(weight|skin))?$/.test(id));
  assert.equal(lists.length, 6);
  for (const id of lists) {
    assert.ok(optionsOf(id).length <= 10, `${id}: at most 10 rows`);
    const offered = centres(id).map((title) => matchClinic(clinicNameFor(title), labels).value);
    for (const label of labels) assert.ok(offered.includes(label), `${id} has no ${label}`);
  }
});

test("phone: another country code takes its own number, sent with that code; a whole number under 11 digits fails", () => {
  const abroad = { ...valid, phone: "501234567" };
  assert.equal(validateConsultation(abroad, NOW, "971").phone, undefined);
  assert.equal(validateConsultation(abroad, NOW).phone, consultationCopy.errors.phone);
  assert.equal(validateConsultation({ ...valid, phone: "12345678" }, NOW, "64").phone, consultationCopy.errors.phoneIntl);
  assert.equal(toConsultationInput(abroad, "", true, true, "971").phone, "+971501234567");
  assert.equal(toConsultationInput(valid).phone, `+91${valid.phone}`);
});
