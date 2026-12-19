import assert from "node:assert/strict";
import { test } from "node:test";
import { formatYogaPrice } from "./yoga-format";

test("formats paise as a one-time price", () => {
  assert.equal(formatYogaPrice(199900), "₹1,999");
  assert.equal(formatYogaPrice(249900), "₹2,499");
  assert.equal(formatYogaPrice(179910), "₹1,799.10");
});
