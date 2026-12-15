import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorProfiles } from "../content/doctor-profiles";
import { doctors } from "../content/home";
import { doctorDescription, doctorJsonLd, doctorTitle } from "./doctor-seo";

// Run: packages/db/node_modules/.bin/tsx --tsconfig apps/storefront/tsconfig.json --test apps/storefront/src/lib/*.test.ts   (from the repo root)
// The doctor cards come from content/home; the long profiles from content/doctor-profiles, keyed by slug. They must match.

test("doctor slugs are unique, and the addresses already in use have not moved", () => {
  const slugs = doctors.map((d) => d.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const s of ["dr-krishna-kumar", "dr-deepika", "dr-akkamahadevi-d", "dr-geetika-thakur", "dr-kishan", "dr-ajna-jasmin-j"]) assert.ok(slugs.includes(s), s);
});

test("every long profile belongs to a doctor and has no empty part", () => {
  const slugs = new Set(doctors.map((d) => d.slug));
  for (const [slug, p] of Object.entries(doctorProfiles)) {
    assert.ok(slugs.has(slug), slug);
    assert.ok(p.headline && p.credentials.items.length && p.expertise.groups.length && p.faqs.length && p.cta.title && p.keywords.length, slug);
    for (const g of p.expertise.groups) assert.ok(g.text || g.items?.length, `${slug}: ${g.title}`);
    for (const f of p.faqs) assert.ok(f.q.endsWith("?") && f.a.length, `${slug}: ${f.q}`);
    // nothing from the writer's notes or the heading emojis may reach the page
    assert.doesNotMatch(JSON.stringify(p), /SEO Keywords|\[Book|recommendation:|\p{Extended_Pictographic}/u, slug);
  }
});

test("page title, description and structured data", () => {
  const d = doctors.find((x) => x.slug === "dr-kishan")!;
  const p = doctorProfiles[d.slug];
  assert.equal(doctorTitle(d, p), "Dr. Kishan G N: Senior Ayurvedic Physician");
  for (const doc of doctors) assert.ok(doctorDescription(doc).length <= 161, doc.slug);
  const graph = doctorJsonLd(d, p, "https://example.test/")["@graph"];
  assert.equal((graph[0] as { url: string }).url, "https://example.test/doctors/dr-kishan");
  assert.equal((graph[1] as { mainEntity: unknown[] }).mainEntity.length, p.faqs.length);
  assert.equal(doctorJsonLd(d, undefined, "https://example.test")["@graph"].length, 1);
});

test("only the doctors in Keva's profile document are listed, each with a profile and a cut-out photo", () => {
  assert.deepEqual(doctors.map((x) => x.slug).sort(), Object.keys(doctorProfiles).sort());
  for (const x of doctors) assert.ok(x.cutout, x.slug);
});
