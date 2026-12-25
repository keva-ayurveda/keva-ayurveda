import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_ENQUIRY,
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
  assert.ok(validateEnquiry({ ...ok, name: "   " }).name);
});

test("toEnquiryInput: saved as an enquiry, +91 phone, empty optional fields left out, honeypot passed on", () => {
  const v = { name: " Asha ", phone: "9876543210", clinic: "", message: "  ", consent: true, updates: true };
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

test("enquiryWhatsappHref: carries the details to the clinic's number", () => {
  const href = enquiryWhatsappHref({ name: "Asha", phone: "9876543210", clinic: "Indiranagar", message: "Fees", consent: true, updates: true }, "918050080058");
  assert.ok(href.startsWith("https://api.whatsapp.com/send?phone=918050080058&text="));
  const text = decodeURIComponent(href.split("text=")[1]!);
  assert.ok(text.includes("Name: Asha") && text.includes("+919876543210") && text.includes("Indiranagar") && text.includes("Enquiry: Fees"));
});
