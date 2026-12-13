import assert from "node:assert/strict";
import { test } from "node:test";
import { diseases } from "../content/diseases";
import { layoutDisease } from "./disease-layout";

// Run: node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts   (from the repo root)

test("no two neighbouring blocks of a disease page share a layout", () => {
  for (const d of diseases) {
    const { about, treatment } = layoutDisease(d.sections);
    for (const run of [about, treatment]) {
      run.forEach((b, i) => {
        if (i > 0) assert.notEqual(b.layout, run[i - 1].layout, `${d.slug}: "${run[i - 1].heading}" and "${b.heading}" are both ${b.layout}`);
      });
    }
  }
});

test("every page keeps both halves, and no block is empty", () => {
  for (const d of diseases) {
    const { about, treatment } = layoutDisease(d.sections);
    assert.ok(about.length > 0 && treatment.length > 0, d.slug);
    for (const b of [...about, ...treatment]) {
      const size = b.paragraphs.length + b.items.length + (b.table?.rows.length ?? 0) + (b.parts?.length ?? 0);
      assert.ok(size > 0, `${d.slug}: ${b.heading}`);
      for (const p of b.parts ?? []) assert.ok(p.items.length > 0, `${d.slug}: ${b.heading} / ${p.heading}`);
    }
  }
});

test("the page order is the same everywhere: what it is first, then symptoms", () => {
  for (const d of diseases) {
    const kinds = layoutDisease(d.sections).about.map((b) => b.kind);
    const sorted = [...kinds].sort((a, b) => ["definition", "symptoms", "causes", "view"].indexOf(a) - ["definition", "symptoms", "causes", "view"].indexOf(b));
    assert.deepEqual(kinds, sorted, d.slug);
  }
});

test("only contact sections leave the page body, and their text goes to the booking card", () => {
  for (const d of diseases) {
    const { about, treatment, contact } = layoutDisease(d.sections);
    const shown = [...about, ...treatment].flatMap((b) => [...b.paragraphs, ...b.items, ...(b.parts ?? []).flatMap((p) => [...p.paragraphs, ...p.items])]).join("\n");
    for (const s of d.sections) {
      const isContact = !/^why /i.test(s.heading) && /contact|^consult|^book|\bbook your\b|talk to|get expert|^need a|struggling|regain|take (the|control)|^start|live pain|achieve|boost your health|personalized ayurvedic care/i.test(s.heading);
      if (isContact) continue;
      for (const t of [...(s.paragraphs ?? []), ...(s.items ?? [])]) assert.ok(shown.includes(t), `${d.slug}: text of "${s.heading}" is missing`);
    }
    if (contact) assert.ok(d.sections.some((s) => s.paragraphs?.includes(contact)), d.slug);
  }
});
