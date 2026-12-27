import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { branchPages } from "../content/branches";
import { branchBanner, branchBannerFile, branchPhotos, branchPhotoSrc } from "../content/branch-photos";

const publicDir = join(import.meta.dirname, "../../public");

test("branch photos belong to branches that have a page", () => {
  const ids = new Set(branchPages.map((b) => b.id));
  for (const id of Object.keys(branchPhotos)) assert.ok(ids.has(id), `${id} is not a branch with a page`);
});

test("each branch with photos has two to four, each with a file and a description", () => {
  for (const [id, photos] of Object.entries(branchPhotos)) {
    assert.ok(photos.length >= 2 && photos.length <= 4, `${id} has ${photos.length} photos`);
    for (const p of photos) {
      assert.ok(existsSync(join(publicDir, branchPhotoSrc(id, p))), `${branchPhotoSrc(id, p)} is missing`);
      assert.ok(p.alt.trim().length > 10, `${id}/${p.file} needs a description`);
    }
  }
});

test("branches with a 360° street view banner carry no photos", () => {
  for (const b of branchPages) if (b.streetView) assert.equal(branchPhotos[b.id], undefined, `${b.id} keeps its 360° view only`);
});

test("every branch with photos has a banner photo, and each banner is one of that branch's photos", () => {
  for (const id of Object.keys(branchPhotos)) assert.ok(branchBanner(id), `${id} has no banner photo`);
  for (const id of Object.keys(branchBannerFile)) assert.ok(branchBanner(id), `${id}'s banner is not one of its photos`);
});
