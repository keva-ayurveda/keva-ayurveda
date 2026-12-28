import { test } from "node:test";
import assert from "node:assert/strict";
import { inMobileOf, nationalDigitsOf } from "@store/core";
import { typedMobile } from "../components/store/checkout/india";
import { enquiryCopy } from "../content/enquiry";
import {
  COUNTRY_CODES,
  EMPTY_ENQUIRY,
  ENQUIRY_MESSAGE_MAX,
  typedPhone,
  validPhone,
  ENQUIRY_DELAY_MS,
  enquiryWhatsappHref,
  quietPath,
  remainingDelay,
  toEnquiryInput,
  validateEnquiry,
} from "./enquiry-popup";

test("quietPath: booking, payment, cart, account and sign-in pages are never covered", () => {
  for (const p of ["/book-consultation", "/checkout", "/checkout/confirmation", "/cart", "/account", "/account/login", "/auth/callback", "/track"])
    assert.equal(quietPath(p), true, p);
  for (const p of ["/", "/diseases/back-pain", "/doctors", "/shop", "/products/oil", "/accounting", "/cartoon"])
    assert.equal(quietPath(p), false, p);
});

test("remainingDelay: counts from the session's first page, not from each page", () => {
  assert.equal(remainingDelay(1_000, 1_000), ENQUIRY_DELAY_MS);
  assert.equal(remainingDelay(1_000, 5_000), ENQUIRY_DELAY_MS - 4_000);
  assert.equal(remainingDelay(1_000, 1_000 + ENQUIRY_DELAY_MS + 60_000), 0);
  // A stored value that is broken or in the future waits in full.
  assert.equal(remainingDelay(Number.NaN, 5_000), ENQUIRY_DELAY_MS);
  assert.equal(remainingDelay(9_000, 5_000), ENQUIRY_DELAY_MS);
});

test("validateEnquiry: name, a 10-digit Indian mobile and the consent tick are required; clinic and message are not", () => {
  // both tick boxes start ticked; the contact one is required
  assert.equal(EMPTY_ENQUIRY.consent, true);
  assert.equal(EMPTY_ENQUIRY.updates, true);
  assert.deepEqual(Object.keys(validateEnquiry(EMPTY_ENQUIRY)).sort(), ["name", "phone"]);
  assert.deepEqual(Object.keys(validateEnquiry({ ...EMPTY_ENQUIRY, consent: false })).sort(), ["consent", "name", "phone"]);
  const ok = { ...EMPTY_ENQUIRY, name: "Asha", phone: "9876543210", consent: true };
  assert.deepEqual(validateEnquiry(ok), {});
  assert.ok(validateEnquiry({ ...ok, phone: "1234567890" }).phone);
  assert.ok(validateEnquiry({ ...ok, phone: "98765" }).phone);
  assert.equal(validateEnquiry({ ...ok, name: "   " }).name, enquiryCopy.errors.name);
});

test("validateEnquiry: a name is letters only, and the question fits what the API keeps", () => {
  const ok = { ...EMPTY_ENQUIRY, name: "Asha", phone: "9876543210", consent: true };
  assert.equal(validateEnquiry({ ...ok, name: "Asha 2" }).name, enquiryCopy.errors.nameLetters);
  assert.equal(validateEnquiry({ ...ok, name: "A" }).name, enquiryCopy.errors.nameLetters);
  assert.deepEqual(validateEnquiry({ ...ok, name: "Mary-Anne D'Souza" }), {});
  assert.deepEqual(validateEnquiry({ ...ok, message: "x".repeat(ENQUIRY_MESSAGE_MAX) }), {});
  assert.equal(validateEnquiry({ ...ok, message: "x".repeat(ENQUIRY_MESSAGE_MAX + 1) }).message, enquiryCopy.errors.message);
});

test("toEnquiryInput: saved as an enquiry, +91 phone, empty optional fields left out, honeypot passed on", () => {
  const v = { name: " Asha ", country: "91", phone: "9876543210", clinic: "", message: "  ", consent: true, updates: true };
  assert.deepEqual(toEnquiryInput(v), {
    kind: "enquiry",
    name: "Asha",
    phone: "+919876543210",
    contactConsent: true,
    whatsappUpdates: true,
    website: "",
  });
  assert.deepEqual(toEnquiryInput({ ...v, clinic: "Indiranagar", message: " Back pain " }, "bot"), {
    kind: "enquiry",
    name: "Asha",
    phone: "+919876543210",
    topic: "Back pain",
    location: "Indiranagar",
    contactConsent: true,
    whatsappUpdates: true,
    website: "bot",
  });
  // the updates box unticked is sent as false, so the API saves it as not agreed
  assert.equal(toEnquiryInput({ ...v, updates: false }).whatsappUpdates, false);
});

test("toEnquiryInput: a swarnabindu dates tag goes in the body only when given, even with the message cleared", () => {
  const v = { name: "Asha", country: "91", phone: "9876543210", clinic: "", message: "Hello", consent: true, updates: true };
  assert.equal(toEnquiryInput(v, "", "swarnabindu_dates").tag, "swarnabindu_dates");
  // the visitor deleted the pre-filled text: the tag still goes, and there is no topic
  const cleared = toEnquiryInput({ ...v, message: "" }, "", "swarnabindu_dates");
  assert.equal(cleared.tag, "swarnabindu_dates");
  assert.equal("topic" in cleared, false);
  // no tag given: no tag key at all
  assert.equal("tag" in toEnquiryInput(v), false);
  assert.equal("tag" in toEnquiryInput(v, "bot"), false);
});

test("enquiryWhatsappHref: carries the details to the clinic's number", () => {
  const href = enquiryWhatsappHref({ name: "Asha", country: "91", phone: "9876543210", clinic: "Indiranagar", message: "Fees", consent: true, updates: true }, "918050080058");
  assert.ok(href.startsWith("https://api.whatsapp.com/send?phone=918050080058&text="));
  const text = decodeURIComponent(href.split("text=")[1]!);
  assert.ok(text.includes("Name: Asha") && text.includes("+919876543210") && text.includes("Indiranagar") && text.includes("Enquiry: Fees"));
});

test("phone: India keeps 10 digits starting 6-9; other countries 6 to 12 digits, sent with their code", () => {
  assert.equal(typedPhone("+91 98765 43210", "91"), "9876543210");
  assert.equal(typedPhone("098765 43210", "91"), "9876543210");
  assert.equal(typedPhone("050 123 4567", "971"), "501234567");
  assert.ok(validPhone("9876543210", "91") && !validPhone("501234567", "91"));
  assert.ok(validPhone("501234567", "971") && !validPhone("12345", "971"));
  const v = { ...EMPTY_ENQUIRY, name: "Asha", country: "971", phone: "501234567" };
  assert.deepEqual(validateEnquiry(v), {});
  assert.equal(toEnquiryInput(v).phone, "+971501234567");
  assert.equal(COUNTRY_CODES[0]?.code, "91");
  assert.equal(EMPTY_ENQUIRY.country, "91");
});

// ---- The shared normalisers behave as the storefront's own helpers did ----

/** The helpers as they were before @store/core took them over, kept here to show nothing changed for a visitor. */
const legacyTypedMobile = (raw: string) => {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("0091")) d = d.slice(4);
  else if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
};
const legacyTypedPhone = (raw: string, country: string) => {
  const digits = raw.replace(/\D/g, "");
  return country === "91" ? digits.replace(/^(?:91|0)(?=\d{10}$)/, "").slice(0, 10) : digits.replace(/^0+/, "").slice(0, 12);
};

test("typedMobile is the shared inMobileOf, and gives what the old helper gave", () => {
  const inputs = ["", "9", "98765", "9876543210", "+91 98765 43210", "+91-98765-43210", "098765 43210", "919876543210", "0091 98765 43210", "91 98765 43210", "98765432101"];
  for (const raw of inputs) {
    assert.equal(typedMobile(raw), inMobileOf(raw), raw);
    assert.equal(typedMobile(raw), legacyTypedMobile(raw), raw);
  }
});

test("typedPhone is the shared nationalDigitsOf, and gives what the old helper gave", () => {
  const india = ["", "9876543210", "+91 98765 43210", "+91-98765-43210", "098765 43210", "919876543210", "98765", "91 98765 43210"];
  for (const raw of india) {
    assert.equal(typedPhone(raw, "91"), nationalDigitsOf(raw, "91"), raw);
    assert.equal(typedPhone(raw, "91"), legacyTypedPhone(raw, "91"), raw);
  }
  const abroad = ["050 123 4567", "501234567", "+971 50 123 4567", "0044 7700 900123", "7700900123"];
  for (const raw of abroad) {
    assert.equal(typedPhone(raw, "971"), nationalDigitsOf(raw, "971"), raw);
    assert.equal(typedPhone(raw, "971"), legacyTypedPhone(raw, "971"), raw);
  }
  // Where the two differ, the shared helper is the better one: "0091" is a country code, not two trunk zeros.
  assert.equal(typedPhone("0091 98765 43210", "91"), "9876543210");
});
