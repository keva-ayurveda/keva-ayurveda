import { test } from "node:test";
import assert from "node:assert/strict";
import { branchPages } from "@/content/branches";
import { branchWriteups } from "@/content/branch-writeups";

test("every branch page has a write-up, and every write-up belongs to a branch page", () => {
  const ids = branchPages.map((b) => b.id);
  for (const id of ids) assert.ok(branchWriteups[id], `no write-up for ${id} (content/branch-writeups.ts)`);
  for (const id of Object.keys(branchWriteups)) assert.ok(ids.includes(id), `write-up ${id} has no branch page`);
});

test("each write-up names its own branch and says when it opened", () => {
  for (const b of branchPages) {
    const w = branchWriteups[b.id];
    const text = [w.title, ...w.body].join(" ");
    assert.ok([b.name, ...(b.aka ?? [])].some((n) => text.includes(n)) || text.includes(b.city), `${b.id}: branch not named`);
    if (b.opened) assert.ok(text.includes(String(b.opened)), `${b.id}: opening year ${b.opened} missing`);
  }
});
