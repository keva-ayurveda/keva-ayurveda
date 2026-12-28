import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { branchPages } from "../content/branches";
import { branchReviews } from "../content/branch-reviews";
import { branchDoctors } from "../content/branch-doctors";
import { doctors } from "../content/home";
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

test("every branch with photos and no 360° street view has a banner photo, and each banner is one of that branch's photos", () => {
  for (const b of branchPages) if (branchPhotos[b.id] && !b.streetView) assert.ok(branchBanner(b.id), `${b.id} has no banner photo`);
  for (const id of Object.keys(branchBannerFile)) assert.ok(branchBanner(id), `${id}'s banner is not one of its photos`);
});

test("branch reviews belong to branches with a page, keep their stars in range and carry the reviewer's own words", () => {
  const ids = new Set(branchPages.map((b) => b.id));
  for (const [id, r] of Object.entries(branchReviews)) {
    assert.ok(ids.has(id), `${id} is not a branch with a page`);
    assert.ok(r.rating >= 1 && r.rating <= 5 && r.count > 0, `${id} rating`);
    assert.ok(r.reviews.length >= 2, `${id} needs at least two reviews`);
    for (const v of r.reviews) assert.ok(v.name.trim() && v.text.trim() && v.stars >= 1 && v.stars <= 5, `${id}: ${v.name}`);
  }
});

test("each branch's doctors are doctors with a profile, or named ones without", () => {
  const slugs = new Set(doctors.map((d) => d.slug));
  const known = new Set(doctors.map((d) => d.name.toLowerCase()));
  for (const [id, list] of Object.entries(branchDoctors)) {
    assert.ok(branchPages.some((b) => b.id === id), `${id} is not a branch with a page`);
    for (const d of list) {
      if (typeof d === "string") assert.ok(slugs.has(d), `${id}: no doctor at /doctors/${d}`);
      else assert.ok(!known.has(d.name.toLowerCase()), `${d.name} has a profile: use its slug`);
    }
  }
});
