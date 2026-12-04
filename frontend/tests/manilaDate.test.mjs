import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, addMonths, daysBetween, formatYmd, lastMonthKeys, manilaHour, manilaToday,
  monthKey, startOfMonth, startOfWeekMonday, startOfYear,
} from "../src/utils/manilaDate.js";

test("manilaToday switches at 00:00 Manila (16:00 UTC), not at UTC midnight", () => {
  assert.equal(manilaToday(new Date("2026-12-04T15:59:59Z")), "2026-12-04"); // 23:59:59 Manila
  assert.equal(manilaToday(new Date("2026-12-04T16:00:00Z")), "2026-12-05"); // 00:00:00 Manila
  assert.equal(manilaToday(new Date("2026-12-04T16:00:01Z")), "2026-12-05"); // 00:00:01 Manila
  assert.equal(manilaToday(new Date("2026-12-04T23:59:59Z")), "2026-12-05"); // 07:59:59 Manila (UTC says Dec 4)
  assert.equal(manilaToday(new Date("2026-12-05T00:00:00Z")), "2026-12-05"); // 08:00:00 Manila
});

test("manilaToday crosses month and year boundaries", () => {
  assert.equal(manilaToday(new Date("2026-12-31T16:00:00Z")), "2027-01-01");
  assert.equal(manilaToday(new Date("2026-01-31T16:00:00Z")), "2026-02-01");
  assert.equal(manilaToday(new Date("2028-02-28T16:00:00Z")), "2028-02-29"); // leap year
  assert.equal(manilaToday(new Date("2026-02-28T16:00:00Z")), "2026-03-01");
});

test("manilaHour uses Manila time", () => {
  assert.equal(manilaHour(new Date("2026-12-04T16:00:00Z")), 0);
  assert.equal(manilaHour(new Date("2026-12-04T15:59:00Z")), 23);
});

test("addMonths clamps to the end of shorter months", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2026-03-31", -1), "2026-02-28");
  assert.equal(addMonths("2026-05-31", -1), "2026-04-30");
  assert.equal(addMonths("2026-12-31", 2), "2027-02-28");
  assert.equal(addMonths("2026-03-31", -3), "2025-12-31");
  assert.equal(addMonths("2026-08-31", -6), "2026-02-28");
});

test("addDays and daysBetween handle month, year and leap boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -6), "2026-02-23");
  assert.equal(daysBetween("2026-12-01", "2026-12-31"), 30);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
});

test("start-of helpers", () => {
  assert.equal(startOfMonth("2026-12-31"), "2026-12-01");
  assert.equal(startOfYear("2026-12-31"), "2026-01-01");
  assert.equal(startOfWeekMonday("2026-12-06"), "2026-11-30"); // Sunday
  assert.equal(startOfWeekMonday("2026-12-07"), "2026-12-07"); // Monday
  assert.equal(startOfWeekMonday("2026-12-09"), "2026-12-07"); // Wednesday
});

test("lastMonthKeys never skips or repeats a month, even on the 29th to 31st", () => {
  assert.deepEqual(lastMonthKeys(6, new Date("2026-08-31T04:00:00Z")),
    ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
  assert.deepEqual(lastMonthKeys(6, new Date("2026-03-31T04:00:00Z")),
    ["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03"]);
  assert.deepEqual(lastMonthKeys(6, new Date("2028-03-29T04:00:00Z")),
    ["2027-10", "2027-11", "2027-12", "2028-01", "2028-02", "2028-03"]);
  // Dec 31 in UTC is already Jan 1 in Manila
  assert.deepEqual(lastMonthKeys(3, new Date("2026-12-31T16:30:00Z")), ["2026-11", "2026-12", "2027-01"]);
  for (const day of ["01-29", "01-30", "01-31", "03-31", "05-31", "07-31", "08-31", "10-31", "12-31"]) {
    const keys = lastMonthKeys(6, new Date(`2026-${day}T04:00:00Z`));
    assert.equal(new Set(keys).size, 6, `duplicate month on ${day}`);
  }
});

test("a full date is never turned into an Invalid Date label", () => {
  assert.equal(formatYmd("2026-03-15", { month: "short", year: "2-digit" }), "Mar 26");
  assert.equal(formatYmd(monthKey("2026-03-15"), { month: "short", year: "2-digit" }), "Mar 26");
  assert.equal(formatYmd("2026-12-31", { month: "short", day: "numeric" }), "Dec 31");
  assert.throws(() => formatYmd("nonsense"), RangeError);
});
