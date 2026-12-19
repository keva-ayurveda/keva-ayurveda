import assert from "node:assert/strict";
import { test } from "node:test";
import { enrolErrorText, validateEnrolForm } from "./yoga-learn";

const err = (error: string) => ({ status: 409, body: { error } });

test("enrol error codes map to the customer wording", () => {
  assert.equal(enrolErrorText(err("already_enrolled")), "You have already bought this course.");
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

test("the form allows the same phone characters as the API (digits, spaces, + and -), so brackets are refused", () => {
  const ok = { name: "Asha Rao", email: "asha@example.com", phone: "+91 98765 43210" };
  assert.ok(validateEnrolForm({ ...ok, phone: "(+91) 98765 43210" }).phone);
  assert.ok(validateEnrolForm({ ...ok, phone: "098765\t43210" }).phone);
});

test("a gateway error before the order says nothing about charges and warns not to pay again", () => {
  const text = enrolErrorText({ status: 502, body: { error: "payment_gateway_error" } });
  assert.doesNotMatch(text, /not been charged/);
  assert.match(text, /do not pay again/);
});
