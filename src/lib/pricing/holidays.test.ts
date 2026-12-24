import test from "node:test";
import assert from "node:assert/strict";
import {
  getSouthAfricanPublicHolidays,
  isSouthAfricanPublicHoliday,
} from "./holidays";

test("computes South African public holidays including Easter and observed Mondays", () => {
  assert.deepEqual(getSouthAfricanPublicHolidays(2025), [
    "2025-01-01",
    "2025-03-21",
    "2025-04-18",
    "2025-04-21",
    "2025-04-27",
    "2025-04-28",
    "2025-05-01",
    "2025-06-16",
    "2025-08-09",
    "2025-09-24",
    "2025-12-16",
    "2025-12-25",
    "2025-12-26",
  ]);

  assert.deepEqual(getSouthAfricanPublicHolidays(2026), [
    "2026-01-01",
    "2026-03-21",
    "2026-04-03",
    "2026-04-06",
    "2026-04-27",
    "2026-05-01",
    "2026-06-16",
    "2026-08-09",
    "2026-08-10",
    "2026-09-24",
    "2026-12-16",
    "2026-12-25",
    "2026-12-26",
  ]);
});

test("adds a Monday when a public holiday falls on a Sunday", () => {
  // Freedom Day 2025 falls on a Sunday; Human Rights Day 2027 does too.
  assert.equal(isSouthAfricanPublicHoliday("2025-04-28"), true);
  assert.equal(isSouthAfricanPublicHoliday("2027-03-22"), true);
  // Saturdays are not observed in South Africa (Women's Day 2025).
  assert.equal(isSouthAfricanPublicHoliday("2025-08-11"), false);
});

test("identifies Easter-derived and fixed-date holidays", () => {
  assert.equal(isSouthAfricanPublicHoliday("2026-04-03"), true); // Good Friday
  assert.equal(isSouthAfricanPublicHoliday("2026-04-06"), true); // Family Day
  assert.equal(isSouthAfricanPublicHoliday("2025-12-16"), true);
  assert.equal(isSouthAfricanPublicHoliday("2025-03-03"), false);
  assert.equal(isSouthAfricanPublicHoliday("not-a-date"), false);
});
