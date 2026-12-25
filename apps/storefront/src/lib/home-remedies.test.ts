import { test } from "node:test";
import assert from "node:assert/strict";
import { remedyLetters } from "@/content/home-remedies";

test("every condition from the live page is here, A to U, with its remedies", () => {
  assert.deepEqual(remedyLetters.map((l) => l.letter).join(""), "ACDFGHIJKLMOPRSU");
  const all = remedyLetters.flatMap((l) => l.conditions);
  assert.equal(all.length, 50);
  for (const l of remedyLetters) for (const c of l.conditions) assert.equal(c.name[0]?.toUpperCase(), l.letter, c.name);
  for (const c of all) assert.ok(c.blocks.length > 0, `${c.name} has no remedies`);
});

test("each condition has its own anchor", () => {
  const ids = remedyLetters.flatMap((l) => l.conditions.map((c) => c.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/);
});
