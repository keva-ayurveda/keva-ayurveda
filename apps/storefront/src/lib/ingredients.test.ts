import { test } from "node:test";
import assert from "node:assert/strict";
import { formatIngredients, parseIngredientLists, splitIngredient } from "./ingredients";

test("splits botanical names after a dash, a spaced hyphen or brackets", () => {
  assert.deepEqual(splitIngredient("Bilva – Aegle marmelos"), { name: "Bilva", detail: "Aegle marmelos" });
  assert.deepEqual(splitIngredient("Jaggery -gud"), { name: "Jaggery", detail: "gud" });
  assert.deepEqual(splitIngredient("Guda- Jaggery."), { name: "Guda", detail: "Jaggery" });
  assert.deepEqual(splitIngredient("Vasaka (Adhatoda zeylanica)"), { name: "Vasaka", detail: "Adhatoda zeylanica" });
  assert.deepEqual(splitIngredient("Amla"), { name: "Amla", detail: null });
  assert.deepEqual(splitIngredient("honey"), { name: "Honey", detail: null });
  // a hyphen inside a word is part of the name
  assert.deepEqual(splitIngredient("Yashti-madhu"), { name: "Yashti-madhu", detail: null });
});

test("turns the Ingredients label and its list into a panel, leaving the rest alone", () => {
  const html =
    "<p>Intro.</p>\n<p><strong>Ingredients:</strong></p>\n<ul>\n<li>Amla</li>\n<li>Bilva &#8211; Aegle marmelos</li>\n</ul>\n<p><strong>Qty:</strong> 100gms</p>";
  const out = formatIngredients(html);
  assert.match(out, /^<p>Intro\.<\/p>\n<section class="ingredients"/);
  assert.match(out, /<span class="ingredients-count">2 ingredients<\/span>/);
  assert.match(out, /<span class="ingredient-name">Bilva<\/span><span class="ingredient-detail">Aegle marmelos<\/span>/);
  assert.match(out, /<\/section>\n<p><strong>Qty:<\/strong> 100gms<\/p>$/);
  assert.doesNotMatch(out, /<p><strong>Ingredients/);
});

test("joins lists split one item per <ul>, handles headings, spans and named blocks", () => {
  const split = formatIngredients("<p><strong>Ingredients:</strong></p>\n<ul>\n<li>A</li>\n</ul>\n<ul>\n<li>B</li>\n</ul>");
  assert.match(split, /2 ingredients/);
  assert.match(formatIngredients("<h4>Ingredients:</h4>\n<ul><li>A</li></ul>"), /class="ingredients"/);
  assert.match(formatIngredients("<p><strong><span>Ingredients:</span></strong></p><ul><li><span>Tulsi </span></li></ul>"), /ingredient-name">Tulsi</);
  assert.match(formatIngredients("<p><strong>Ingredients of Potali:</strong></p><ul><li>A</li></ul>"), /ingredients-title">Ingredients of Potali</);
});

test("lead-in lines become sub-headings and are not counted", () => {
  const items = parseIngredientLists("<ol><li>Tila Thaila</li><li>Prepared from fine powders of each of:</li></ol><ul><li>Vacha</li></ul>");
  assert.equal(items[1]!.lead, true);
  assert.match(formatIngredients(`<p>Ingredients:</p><ol><li>Tila</li><li>Prepared from each of:</li></ol><ul><li>Vacha</li></ul>`), /2 ingredients/);
});

test("leaves descriptions without a recognisable list untouched", () => {
  const html = "<p>Ingredients :</p>\n<p>Nalpamaradi thaila</p>";
  assert.equal(formatIngredients(html), html);
  assert.equal(formatIngredients("<p>The main ingredient is Giloy.</p>"), "<p>The main ingredient is Giloy.</p>");
});
