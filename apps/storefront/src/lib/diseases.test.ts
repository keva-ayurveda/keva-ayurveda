import assert from "node:assert/strict";
import { test } from "node:test";
import { additionalSpecialities, diseaseLinks } from "../content/disease-links";
import { diseases } from "../content/diseases";
import { conditionCategories } from "../content/home";

// Run: node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts   (from the repo root)
// The menu and the /diseases list read content/disease-links; the pages come from content/diseases. They must match.

test("every disease page has one menu link with the same slug, name and category", () => {
  const pages = diseases.map((d) => `${d.slug}|${d.condition}|${d.conditionCategory}`).sort();
  const links = diseaseLinks.map((l) => `${l.slug}|${l.label}|${l.category}`).sort();
  assert.deepEqual(links, pages);
});

test("disease slugs are unique and categories exist", () => {
  assert.equal(new Set(diseases.map((d) => d.slug)).size, diseases.length);
  const ids = new Set(conditionCategories.map((c) => c.id));
  for (const d of diseases) assert.ok(ids.has(d.conditionCategory), d.slug);
});

test("every disease page has an intro, both section groups, and no empty or repeated sections", () => {
  for (const d of diseases) {
    assert.ok(d.intro.length > 40, d.slug);
    assert.ok(d.sections.some((s) => s.group === "disease"), d.slug);
    assert.ok(d.sections.some((s) => s.group === "treatment"), d.slug);
    assert.equal(new Set(d.sections.map((s) => s.heading)).size, d.sections.length, d.slug);
    for (const s of d.sections) {
      assert.ok((s.paragraphs?.length ?? 0) + (s.items?.length ?? 0) + (s.table?.rows.length ?? 0) > 0, `${d.slug}: ${s.heading}`);
      for (const r of s.table?.rows ?? []) assert.equal(r.length, s.table?.head.length, `${d.slug}: ${s.heading}`);
      assert.equal(new Set(s.items).size, s.items?.length ?? 0, `${d.slug}: ${s.heading}`);
    }
  }
});

test("every section of the old Additional Specialities page points to a disease page, with a unique anchor", () => {
  const slugs = new Set(diseases.map((d) => d.slug));
  // Anchors and their aliases share one page, so no id may repeat across them.
  const ids = additionalSpecialities.flatMap((a) => [a.anchor, ...(a.aliases ?? [])]);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of additionalSpecialities) assert.ok(slugs.has(a.slug), a.anchor);
});
