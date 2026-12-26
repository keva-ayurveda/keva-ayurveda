import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeArticleHtml, sanitizeHtml } from "../../../../packages/storefront-kit/src/index";
import { scrubUrl } from "../../../../packages/storefront-kit/src/next/scrub-url";
import { pathShape } from "../../../../packages/storefront-kit/src/api";

test("product HTML cannot style itself over the page", () => {
  const out = sanitizeHtml('<p class="fixed inset-0" style="position:fixed">Hi <a href="https://x.test" target="_blank">x</a></p>');
  assert.doesNotMatch(out, /class=|style=/);
  assert.match(out, /rel="noopener noreferrer"/);
});

test("article HTML keeps section ids and alignment, not classes or ids that shadow scripts", () => {
  const out = sanitizeArticleHtml('<h2 id="causes" class="x">Causes</h2><p id="posthog" style="text-align:center">a</p>');
  assert.match(out, /id="causes"/);
  assert.match(out, /data-align="center"/);
  assert.doesNotMatch(out, /class=|id="posthog"/);
});

test("analytics URLs lose codes, order numbers and searches, and keep campaigns", () => {
  assert.equal(scrubUrl("https://k.test/auth/callback?code=abc"), "https://k.test/auth/callback");
  assert.equal(scrubUrl("/track?number=KEVA-1007"), "/track");
  assert.equal(scrubUrl("/shop?q=pcos&sort=new&utm_source=wa#x"), "/shop?sort=new&utm_source=wa");
  assert.equal(scrubUrl("$direct"), "$direct");
});

test("a failed article request reports no slug", () => {
  assert.equal(pathShape("/v1/articles/pcos-diet?x=1"), "/v1/articles/:slug");
});
