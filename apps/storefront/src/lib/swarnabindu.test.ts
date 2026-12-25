import { test } from "node:test";
import assert from "node:assert/strict";
import { swarnabindu } from "@/content/swarnabindu";
import { swarnabinduRow, toSwarnabinduDates } from "@/lib/swarnabindu";

const poster = swarnabindu.dates.poster;

test("each date shows its month, two-digit day and weekday", () => {
  assert.deepEqual(swarnabinduRow("2027-01-23"), { month: "January", date: "23", day: "Saturday" });
  assert.deepEqual(swarnabinduRow("2027-06-08"), { month: "June", date: "08", day: "Tuesday" });
});

test("the built-in 2027 dates match Keva's poster", () => {
  const y = toSwarnabinduDates(swarnabindu.dates.builtIn, poster);
  assert.ok(y);
  assert.equal(y.year, 2027);
  assert.equal(y.rows.length, 13);
  const short = y.rows.map((r) => `${r.month.slice(0, 3)} ${Number(r.date)} ${r.day.slice(0, 3)}`);
  assert.deepEqual(short, [
    "Jan 23 Sat", "Feb 19 Fri", "Mar 18 Thu", "Apr 15 Thu", "May 12 Wed", "Jun 8 Tue", "Jul 6 Tue",
    "Aug 2 Mon", "Aug 30 Mon", "Sep 26 Sun", "Oct 23 Sat", "Nov 19 Fri", "Dec 17 Fri",
  ]);
});

test("dates from the admin are cleaned: sorted, no repeats, no made-up dates", () => {
  const y = toSwarnabinduDates(["2027-03-18", "2027-01-23", "2027-01-23", "2027-02-30", 5, "x"], poster);
  assert.deepEqual(y?.rows.map((r) => `${r.month} ${r.date}`), ["January 23", "March 18"]);
  assert.equal(toSwarnabinduDates([], poster), null);
});
