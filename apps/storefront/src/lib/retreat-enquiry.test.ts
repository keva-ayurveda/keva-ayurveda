import { test } from "node:test";
import assert from "node:assert/strict";
import { retreatForm } from "../content/retreat";
import { EMPTY_RETREAT, retreatSummary, retreatWhatsappHref, toRetreatInput, validateRetreat, type RetreatValues } from "./retreat-enquiry";

const filled: RetreatValues = {
  name: " Asha Rao ",
  email: " asha@example.com ",
  phone: "9876543210",
  month: "March",
  package: "Skin Care",
  days: "9",
  consent: true,
};

test("validateRetreat: name, email, a 10-digit Indian mobile and the consent tick are required; month, package and days are not", () => {
  assert.deepEqual(Object.keys(validateRetreat(EMPTY_RETREAT)).sort(), ["consent", "email", "name", "phone"]);
  assert.deepEqual(validateRetreat(filled), {});
  assert.deepEqual(validateRetreat({ ...filled, month: "", package: "", days: "" }), {});
});

test("validateRetreat: refuses a mobile that is short or starts below 6, and an email without a domain or over 254 characters", () => {
  assert.ok(validateRetreat({ ...filled, phone: "98765" }).phone);
  assert.ok(validateRetreat({ ...filled, phone: "5876543210" }).phone);
  assert.equal(validateRetreat({ ...filled, email: "asha@" }).email, retreatForm.errors.email);
  assert.equal(validateRetreat({ ...filled, email: `${"a".repeat(250)}@b.co` }).email, retreatForm.errors.email);
});

test("validateRetreat: a name is letters only, with its own message; an empty one keeps the plain one", () => {
  assert.equal(validateRetreat({ ...filled, name: "Asha 2" }).name, retreatForm.errors.nameLetters);
  assert.equal(validateRetreat({ ...filled, name: "A" }).name, retreatForm.errors.nameLetters);
  assert.equal(validateRetreat({ ...filled, name: "  " }).name, retreatForm.errors.name);
  assert.deepEqual(validateRetreat({ ...filled, name: "आशा राव" }), {});
});

test("retreatSummary: lists only what the visitor chose", () => {
  assert.equal(retreatSummary(filled), "Retreat enquiry: Skin Care, 9 days, travelling in March");
  assert.equal(retreatSummary({ ...filled, month: "", days: "" }), "Retreat enquiry: Skin Care");
  assert.equal(retreatSummary(EMPTY_RETREAT), "Retreat enquiry");
});

test("toRetreatInput: an enquiry with +91 in front, trimmed text, the retreat as its location, and the honeypot passed on", () => {
  assert.deepEqual(toRetreatInput(filled, "bot"), {
    kind: "enquiry",
    name: "Asha Rao",
    phone: "+919876543210",
    email: "asha@example.com",
    topic: "Retreat enquiry: Skin Care, 9 days, travelling in March",
    location: "Balkatmane Retreat, Udupi",
    website: "bot",
  });
});

test("retreatWhatsappHref: the details in a pre-filled message to the given number", () => {
  const href = retreatWhatsappHref(filled, "918050080058");
  assert.ok(href.startsWith("https://api.whatsapp.com/send?phone=918050080058&text="));
  const text = decodeURIComponent(href.split("&text=")[1]);
  assert.ok(text.includes("Name: Asha Rao") && text.includes("Phone: +919876543210") && text.includes("Skin Care, 9 days"));
});
