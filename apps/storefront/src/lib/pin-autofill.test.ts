import assert from "node:assert/strict";
import { test } from "node:test";
import { placeFromPin } from "./pin-autofill";

const blr = { pincode: "560001", city: "Bangalore", state: "Karnataka" };
const mum = { pincode: "400001", city: "Mumbai", state: "Maharashtra" };
const empty = { city: "", state: "", placePin: "" };

test("a first PIN fills the empty city and state", () => {
  assert.deepEqual(placeFromPin(empty, blr), { city: "Bangalore", state: "Karnataka", placePin: "560001" });
});

test("a city typed before the PIN is kept, and the empty state is filled", () => {
  assert.deepEqual(placeFromPin({ ...empty, city: "Bengaluru" }, blr), {
    city: "Bengaluru",
    state: "Karnataka",
    placePin: "560001",
  });
});

test("a new PIN replaces the old place, corrected or from a saved address", () => {
  const saved = { city: "Bengaluru", state: "Karnataka", placePin: "560001" };
  assert.deepEqual(placeFromPin(saved, mum), { city: "Mumbai", state: "Maharashtra", placePin: "400001" });
});

test("a new PIN with only its state known clears the old city", () => {
  const r = placeFromPin(placeFromPin(empty, blr), { ...mum, city: null });
  assert.deepEqual(r, { city: "", state: "Maharashtra", placePin: "400001" });
});

test("looking the same PIN up again, as after a reload, keeps a corrected city", () => {
  const corrected = { city: "Bhubaneswar", state: "Odisha", placePin: "751001" };
  assert.deepEqual(placeFromPin(corrected, { pincode: "751001", city: "Khorda", state: "Odisha" }), corrected);
});

test("a lookup that knows no place changes nothing", () => {
  const now = placeFromPin(empty, blr);
  assert.equal(placeFromPin(now, { pincode: "999999", city: null, state: null }), now);
});
