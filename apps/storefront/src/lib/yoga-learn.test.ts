import assert from "node:assert/strict";
import { test } from "node:test";
import { ENROL_NAME_MAX, enrolErrorText, validateEnrolForm } from "./yoga-learn";

const err = (error: string) => ({ status: 409, body: { error } });

test("enrol error codes map to the customer wording", () => {
  assert.equal(enrolErrorText(err("already_enrolled")), "You already have access to this course. You can renew in the last 4 days before it ends.");
  assert.equal(enrolErrorText({ status: 503, body: { error: "yoga_delivery_unavailable" } }), "Enrolment is not available right now. Please try again later.");
  assert.equal(enrolErrorText(err("payment_pending")), "Your earlier payment is still being processed. Please check again in a few minutes.");
  assert.equal(enrolErrorText(err("payment_review")), "We could not confirm an earlier payment for this course. Please contact us before paying again.");
  assert.match(enrolErrorText(new Error("boom")), /You have not been charged/);
});

test("the form accepts typed Indian and foreign phones and rejects typos", () => {
  const ok = { name: "Asha Rao", email: " Asha@Example.com ", phone: "+91 98765 43210" };
  assert.deepEqual(validateEnrolForm(ok), {});
  assert.deepEqual(validateEnrolForm({ ...ok, phone: "09876543210" }), {});
  assert.deepEqual(validateEnrolForm({ ...ok, phone: "+44 7911 123456" }), {});
  const bad = validateEnrolForm({ name: "A", email: "asha@", phone: "12345" });
  assert.deepEqual(Object.keys(bad).sort(), ["email", "name", "phone"]);
  assert.ok(validateEnrolForm({ ...ok, phone: "98765abcde" }).phone);
  assert.deepEqual(validateEnrolForm({ ...ok, phone: "+91-98765-43210" }), {});
});

test("the phone is read as the API reads it (the shared normaliser): only the digits count, and an Indian number must be a mobile", () => {
  const ok = { name: "Asha Rao", email: "asha@example.com", phone: "+91 98765 43210" };
  assert.deepEqual(validateEnrolForm({ ...ok, phone: "(+91) 98765 43210" }), {});
  assert.deepEqual(validateEnrolForm({ ...ok, phone: "098765\t43210" }), {});
  assert.ok(validateEnrolForm({ ...ok, phone: "+91 12345 67890" }).phone, "an Indian number not starting 6 to 9");
  assert.ok(validateEnrolForm({ ...ok, phone: "5876543210" }).phone);
  assert.ok(validateEnrolForm({ ...ok, phone: "+44 7911" }).phone, "too short with its code");
});

test("the name is letters only (the shared rule), 2 to 120 characters as the API takes it", () => {
  const ok = { name: "Asha Rao", email: "asha@example.com", phone: "+91 98765 43210" };
  assert.ok(validateEnrolForm({ ...ok, name: "Asha 2" }).name);
  assert.ok(validateEnrolForm({ ...ok, name: "A" }).name);
  assert.deepEqual(validateEnrolForm({ ...ok, name: "आशा राव" }), {});
  assert.deepEqual(validateEnrolForm({ ...ok, name: "x".repeat(100) }), {});
  assert.deepEqual(validateEnrolForm({ ...ok, name: "x".repeat(ENROL_NAME_MAX) }), {});
  assert.ok(validateEnrolForm({ ...ok, name: "x".repeat(ENROL_NAME_MAX + 1) }).name);
});

test("the email is the shared rule: a letters-only top-level domain, at most 254 characters", () => {
  const ok = { name: "Asha Rao", email: "asha@example.com", phone: "+91 98765 43210" };
  assert.ok(validateEnrolForm({ ...ok, email: "asha@example" }).email);
  assert.ok(validateEnrolForm({ ...ok, email: `${"a".repeat(250)}@b.co` }).email);
  assert.deepEqual(validateEnrolForm({ ...ok, email: " Asha@Example.com " }), {});
});

test("a gateway error before the order says nothing about charges and warns not to pay again", () => {
  const text = enrolErrorText({ status: 502, body: { error: "payment_gateway_error" } });
  assert.doesNotMatch(text, /not been charged/);
  assert.match(text, /do not pay again/);
});
