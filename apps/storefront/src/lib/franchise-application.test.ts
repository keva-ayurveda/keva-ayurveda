import { test } from "node:test";
import assert from "node:assert/strict";
import { PERSON_NAME_RE, PLACE_RE as CORE_PLACE_RE, POSTCODE_RE as CORE_POSTCODE_RE } from "@store/core";
import { franchiseApplication as copy } from "../content/franchise-application";
import {
  EMPTY_FRANCHISE,
  NAME_RE,
  PLACE_RE,
  POSTCODE_RE,
  ageOn,
  franchiseFieldError,
  franchiseWhatsappHref,
  latestBirthDate,
  toFranchiseInput,
  validateFranchise,
  type FranchiseValues,
} from "./franchise-application";

const NOW = new Date(2026, 11, 21); // 21 Dec 2026, local time
const valid: FranchiseValues = {
  ...EMPTY_FRANCHISE,
  name: "Asha Rao",
  dateOfBirth: "1985-04-12",
  education: "MBA",
  occupation: "Business owner",
  phone: "9876543210",
  email: "asha@example.com",
  addressLine1: "12, 5th Cross",
  pinCode: "570001",
  city: "Mysuru",
  state: "Karnataka",
  consent: true,
};
const bad = (patch: Partial<FranchiseValues>) => Object.keys(validateFranchise({ ...valid, ...patch }, NOW));

test("a complete form has nothing to fix; an empty one names every required field", () => {
  assert.deepEqual(validateFranchise(valid, NOW), {});
  assert.deepEqual(Object.keys(validateFranchise(EMPTY_FRANCHISE, NOW)), [
    "name",
    "dateOfBirth",
    "education",
    "occupation",
    "phone",
    "email",
    "addressLine1",
    "pinCode",
    "city",
    "state",
    "consent",
  ]);
});

test("each rule rejects a wrong value", () => {
  assert.deepEqual(bad({ name: "Asha 2" }), ["name"]);
  assert.deepEqual(bad({ name: "A" }), ["name"]);
  assert.deepEqual(bad({ phone: "1234567890" }), ["phone"]);
  assert.deepEqual(bad({ phone: "98765" }), ["phone"]);
  assert.deepEqual(bad({ email: "asha@example" }), ["email"]);
  assert.deepEqual(bad({ city: "Mysuru 570001" }), ["city"]);
  assert.deepEqual(bad({ state: "KA-01" }), ["state"]);
  assert.deepEqual(bad({ reason: "x".repeat(1001) }), ["reason"]);
  assert.deepEqual(bad({ consent: false }), ["consent"]);
});

test("names and places in other scripts and with ordinary marks pass", () => {
  assert.deepEqual(bad({ name: "आशा राव" }), []);
  assert.deepEqual(bad({ name: "Mary-Anne D'Souza Jr." }), []);
  assert.deepEqual(bad({ state: "Jammu & Kashmir" }), []);
});

test("the form's rules are the shared ones in @store/core, under the names it has always used", () => {
  assert.equal(NAME_RE, PERSON_NAME_RE);
  assert.equal(PLACE_RE, CORE_PLACE_RE);
  assert.equal(POSTCODE_RE, CORE_POSTCODE_RE);
});

test("a second address line too long gets its own message, not the first line's", () => {
  assert.equal(franchiseFieldError("addressLine2", { ...valid, addressLine2: "x".repeat(121) }, NOW), copy.errors.addressLine2);
  assert.notEqual(copy.errors.addressLine2, copy.errors.addressLine1);
  assert.equal(franchiseFieldError("addressLine2", { ...valid, addressLine2: "x".repeat(120) }, NOW), "");
  assert.equal(franchiseFieldError("addressLine2", { ...valid, addressLine2: "" }, NOW), "");
});

test("an email over 254 characters is refused, as the API refuses it", () => {
  assert.deepEqual(bad({ email: `${"a".repeat(250)}@b.co` }), ["email"]);
});

test("the applicant must be 18 or older, and the date real", () => {
  assert.equal(ageOn("2008-12-21", NOW), 18);
  assert.equal(ageOn("2008-12-22", NOW), 17);
  assert.equal(ageOn("1985-02-30", NOW), null);
  assert.deepEqual(bad({ dateOfBirth: "2008-12-22" }), ["dateOfBirth"]);
  assert.deepEqual(bad({ dateOfBirth: "2008-12-21" }), []);
  assert.equal(latestBirthDate(NOW), "2008-12-21");
});

test("a PIN code is six digits in India, a postcode elsewhere", () => {
  assert.equal(franchiseFieldError("pinCode", { ...valid, pinCode: "05700" }, NOW) !== "", true);
  assert.deepEqual(bad({ pinCode: "SW1A 1AA" }), ["pinCode"]);
  assert.deepEqual(bad({ country: "United Kingdom", pinCode: "SW1A 1AA" }), []);
});

test("the request body carries every answer whole, trimmed, with +91 on the phone", () => {
  const long = "Growth. ".repeat(100).trim();
  const input = toFranchiseInput({ ...valid, name: "  Asha Rao ", addressLine2: " Jayanagar ", reason: ` ${long} ` }, "");
  assert.equal(input.name, "Asha Rao");
  assert.equal(input.phone, "+919876543210");
  assert.equal(input.addressLine2, "Jayanagar");
  assert.equal(input.reason, long);
  assert.equal(input.consent, true);
  assert.equal(input.website, "");
});

test("the WhatsApp fallback carries only contact details", () => {
  const text = decodeURIComponent(franchiseWhatsappHref(valid, "918050080058").split("text=")[1]!);
  assert.match(text, /Name: Asha Rao\nPhone: \+919876543210\nEmail: asha@example\.com\nLocation: Mysuru, Karnataka, India$/);
  assert.doesNotMatch(text, /1985/);
});
