import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isPastEvent,
  compareByDateAsc,
  compareByDateDesc,
  formatEventDate,
  formatEventTime,
} from "./events.ts";

test("isPastEvent: false when the event is in the future", () => {
  const now = new Date("2026-07-09T12:00:00Z");
  const event = { date: new Date("2026-07-10T19:00:00Z") };
  assert.equal(isPastEvent(event, now), false);
});

test("isPastEvent: true when the event is in the past", () => {
  const now = new Date("2026-07-09T12:00:00Z");
  const event = { date: new Date("2026-01-01T19:00:00Z") };
  assert.equal(isPastEvent(event, now), true);
});

test("isPastEvent: uses endDate over date when present", () => {
  const now = new Date("2026-07-09T21:00:00Z");
  // Started in the past but hasn't ended yet
  const event = {
    date: new Date("2026-07-09T18:00:00Z"),
    endDate: new Date("2026-07-09T22:00:00Z"),
  };
  assert.equal(isPastEvent(event, now), false);
});

test("compareByDateAsc: sorts earliest first", () => {
  const a = { date: new Date("2026-08-01T00:00:00Z") };
  const b = { date: new Date("2026-07-01T00:00:00Z") };
  assert.ok(compareByDateAsc(a, b) > 0);
  assert.ok(compareByDateAsc(b, a) < 0);
});

test("compareByDateDesc: sorts latest first", () => {
  const a = { date: new Date("2026-08-01T00:00:00Z") };
  const b = { date: new Date("2026-07-01T00:00:00Z") };
  assert.ok(compareByDateDesc(a, b) < 0);
  assert.ok(compareByDateDesc(b, a) > 0);
});

test("formatEventDate: formats as a full UK date", () => {
  const date = new Date("2026-12-25T12:00:00Z");
  assert.equal(formatEventDate(date), "Friday, 25 December 2026");
});

test("formatEventTime: renders in UK local time, accounting for BST", () => {
  const date = new Date("2026-08-15T18:45:00Z"); // 19:45 BST
  assert.equal(formatEventTime(date), "19:45");
});
