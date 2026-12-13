import assert from "node:assert/strict";
import { test } from "node:test";
import type { YogaCourse } from "@store/storefront-kit";
import { courseDescription, courseJsonLd, faqJsonLd } from "./yoga-seo";
import { accessLabel, accessPhrase, formatYogaPrice } from "./yoga-format";

const course: YogaCourse = {
  slug: "demo",
  title: "Demo",
  subtitle: "Sub",
  description: "About it",
  keywords: null,
  lengthDays: 30,
  status: "live",
  enrollable: true,
  priceFrom: { amount: 199900, accessDays: 30 },
  lessons: [],
  priceOptions: [{ id: "p1", label: "Monthly", amount: 199900, accessDays: 30 }],
};

test("formats paise and access days as a price", () => {
  assert.equal(formatYogaPrice(199900, 30), "₹1,999/month");
  assert.equal(formatYogaPrice(499900, 90), "₹4,999/3 months");
  assert.equal(accessLabel(365), "year");
  assert.equal(accessLabel(7), "7 days");
  assert.equal(accessPhrase(30), "1 month");
  assert.equal(accessPhrase(90), "3 months");
  assert.equal(accessPhrase(365), "1 year");
});

test("Course structured data has offers in rupees", () => {
  const ld = courseJsonLd(course, { name: "Site", url: "https://x.test/" }, "About it") as Record<string, unknown>;
  assert.equal(ld["@type"], "Course");
  assert.equal(ld.url, "https://x.test/yoga/courses/demo");
  assert.equal(ld.timeRequired, "P30D");
  assert.equal((ld.offers as { price: string }[])[0]!.price, "1999.00");
});

test("Course structured data leaves out offers when the course is not enrollable or coming soon", () => {
  const a = courseJsonLd({ ...course, enrollable: false }, { name: "S", url: "https://x.test" }, "d");
  assert.equal("offers" in a, false);
  const b = courseJsonLd({ ...course, status: "coming_soon" }, { name: "S", url: "https://x.test" }, "d");
  assert.equal("offers" in b, false);
});

test("Course structured data leaves out offers without price options", () => {
  const ld = courseJsonLd({ ...course, priceOptions: [] }, { name: "S", url: "https://x.test" }, "d");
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
