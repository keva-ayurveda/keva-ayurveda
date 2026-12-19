import assert from "node:assert/strict";
import { test } from "node:test";
import type { YogaCourse } from "@store/storefront-kit";
import { courseDescription, courseJsonLd, faqJsonLd } from "./yoga-seo";

const course: YogaCourse = {
  slug: "demo",
  title: "Demo",
  subtitle: "Sub",
  description: "About it",
  keywords: null,
  lengthDays: 30,
  status: "live",
  enrollable: true,
  price: 199900,
};

test("Course structured data has offers in rupees", () => {
  const ld = courseJsonLd(course, { name: "Site", url: "https://x.test/" }, "About it", true) as Record<string, unknown>;
  assert.equal(ld["@type"], "Course");
  assert.equal(ld.url, "https://x.test/yoga/courses/demo");
  assert.equal(ld.timeRequired, "P30D");
  assert.equal((ld.offers as { price: string }).price, "1999.00");
});

test("Course structured data leaves out offers when the course is not enrollable or coming soon", () => {
  const a = courseJsonLd({ ...course, enrollable: false }, { name: "S", url: "https://x.test" }, "d", true);
  assert.equal("offers" in a, false);
  const b = courseJsonLd({ ...course, status: "coming_soon" }, { name: "S", url: "https://x.test" }, "d", true);
  assert.equal("offers" in b, false);
});

test("Course structured data leaves out offers without a price", () => {
  const ld = courseJsonLd({ ...course, price: null }, { name: "S", url: "https://x.test" }, "d", true);
  assert.equal("offers" in ld, false);
});

test("Course structured data leaves out offers while yoga payments are off", () => {
  const ld = courseJsonLd(course, { name: "S", url: "https://x.test" }, "d", false);
  assert.equal("offers" in ld, false);
});

test("a course without a description gets a plain one", () => {
  assert.equal(courseDescription(course, "Site"), "Demo: Sub. A 30-day yoga therapy course from Site.");
});

test("FAQ structured data lists the questions as given", () => {
  const ld = faqJsonLd([{ q: "Q?", a: "A." }]);
  assert.equal(ld.mainEntity[0]!.acceptedAnswer.text, "A.");
  assert.equal(ld.mainEntity[0]!.name, "Q?");
});
