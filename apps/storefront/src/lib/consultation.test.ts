import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { bookingHref } from "../content/site";
import {
  dateBounds,
  feeViewFor,
  formatBookingDate,
  placementFrom,
  primaryLabel,
  secondaryLabel,
  toConsultationInput,
  validateConsultation,
  whatsappHref,
  type ConsultationValues,
  type PaymentArea,
} from "./consultation";

// 10:00 India time on 19 Dec 2026.
const NOW = new Date("2026-12-19T04:30:00Z");

const valid: ConsultationValues = {
  name: "Asha Rao",
  phone: "98765 43210",
  email: "",
  visitType: "new",
  concern: "Skin Care",
  note: "",
  location: "Bangalore - BTM Layout",
  preferredDate: "2026-12-22",
  heardFrom: "",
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

test("validateConsultation: phone shapes the API accepts pass, short or junk numbers fail", () => {
  for (const phone of ["9876543210", "98765 43210", "+91 98765 43210", "098765-43210", "+44 20 7946 0958"]) {
    assert.equal(validateConsultation({ ...valid, phone }, NOW).phone, undefined, phone);
  }
  for (const phone of ["12345", "phone", "98765 4321", "+91 98765 43210 99999"]) {
    assert.ok(validateConsultation({ ...valid, phone }, NOW).phone, phone);
  }
});

test("validateConsultation: a malformed email fails, optional text has length limits", () => {
  assert.ok(validateConsultation({ ...valid, email: "asha@" }, NOW).email);
  assert.equal(validateConsultation({ ...valid, email: "asha@example.com" }, NOW).email, undefined);
  assert.ok(validateConsultation({ ...valid, note: "x".repeat(501) }, NOW).note);
  assert.equal(validateConsultation({ ...valid, note: "x".repeat(500) }, NOW).note, undefined);
  assert.ok(validateConsultation({ ...valid, name: "x".repeat(81) }, NOW).name);
});

test("validateConsultation: the date must be today to 90 days ahead, India time", () => {
  assert.equal(validateConsultation({ ...valid, preferredDate: "2026-12-19" }, NOW).preferredDate, undefined);
  assert.equal(validateConsultation({ ...valid, preferredDate: "2027-03-19" }, NOW).preferredDate, undefined);
  assert.ok(validateConsultation({ ...valid, preferredDate: "2027-03-20" }, NOW).preferredDate);
  assert.ok(validateConsultation({ ...valid, preferredDate: "2026-12-18" }, NOW).preferredDate);
  assert.ok(validateConsultation({ ...valid, preferredDate: "2026-02-30" }, NOW).preferredDate);
});

test("validateConsultation: visit type must be one of the two", () => {
  assert.ok(validateConsultation({ ...valid, visitType: "other" }, NOW).visitType);
  assert.equal(validateConsultation({ ...valid, visitType: "followup" }, NOW).visitType, undefined);
});

test("dateBounds: 23:59 India time is still that day, 00:01 is the next", () => {
  // 23:59 IST on 19 Dec = 18:29 UTC on 19 Dec.
  assert.deepEqual(dateBounds(new Date("2026-12-19T18:29:00Z")), { min: "2026-12-19", max: "2027-03-19" });
  // 00:01 IST on 20 Dec = 18:31 UTC on 19 Dec.
  assert.deepEqual(dateBounds(new Date("2026-12-19T18:31:00Z")), { min: "2026-12-20", max: "2027-03-20" });
});

test("secondaryLabel: online consultation pays later, a clinic visit pays at the clinic", () => {
  assert.equal(secondaryLabel("Online Consultation"), "Book now, pay later");
  assert.equal(secondaryLabel("Bangalore - BTM Layout"), "Book now, pay at the clinic");
  assert.equal(secondaryLabel(""), "Book now, pay at the clinic");
});

test("toConsultationInput: trims, drops empty optional fields, adds the empty honeypot", () => {
  assert.deepEqual(toConsultationInput({ ...valid, name: " Asha Rao ", heardFrom: "Google" }), {
    name: "Asha Rao",
    phone: "98765 43210",
    visitType: "new",
    concern: "Skin Care",
    location: "Bangalore - BTM Layout",
    preferredDate: "2026-12-22",
    heardFrom: "Google",
    website: "",
  });
});

test("whatsappHref: name, phone, clinic and date only, never the concern or note", () => {
  const href = whatsappHref({ ...valid, note: "private note" }, "918050080058");
  assert.ok(href.startsWith("https://api.whatsapp.com/send?phone=918050080058&text="));
  const text = decodeURIComponent(href.split("text=")[1]!);
  for (const part of ["Asha Rao", "98765 43210", "Bangalore - BTM Layout", "22 Dec 2026"]) assert.ok(text.includes(part), part);
  for (const part of ["Skin Care", "private note", "new"]) assert.ok(!text.includes(part), part);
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

test("primaryLabel: labelled while sending", () => {
  assert.equal(primaryLabel({ ...area, busy: "pay" }), "Opening payment…");
  assert.equal(primaryLabel({ ...area, session, busy: "verify" }), "Confirming payment…");
  assert.equal(primaryLabel({ ...area, busy: "book" }), "Sending…");
  assert.equal(primaryLabel({ ...area, session, stopped: true, busy: "release" }), "Sending…");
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
