import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getNextRehearsal,
  getNextRehearsalChange,
  ukWallTime,
  REHEARSAL_START_TIME,
  REHEARSAL_END_TIME,
} from "./rehearsals.ts";

// Rehearsal nights used below (every 14 days from Tuesday 14 April 2026):
// 7 July 2026 (BST, UTC+1) and 8 December 2026 (GMT, UTC+0).

test("ukWallTime: 21:45 in BST is 20:45 UTC", () => {
  assert.equal(
    ukWallTime({ year: 2026, month: 7, day: 7 }, 21, 45).toISOString(),
    "2026-07-07T20:45:00.000Z",
  );
});

test("ukWallTime: 21:45 in GMT is 21:45 UTC", () => {
  assert.equal(
    ukWallTime({ year: 2026, month: 12, day: 8 }, 21, 45).toISOString(),
    "2026-12-08T21:45:00.000Z",
  );
});

test("BST rehearsal night: just before 21:45 UK it's tonight's rehearsal", () => {
  const next = getNextRehearsal(new Date("2026-07-07T20:44:59Z")); // 21:44:59 BST
  assert.equal(next.start.toISOString(), "2026-07-07T18:45:00.000Z");
  assert.equal(next.end.toISOString(), "2026-07-07T20:45:00.000Z");
  assert.equal(next.isToday, true);
});

test("BST rehearsal night: just after 21:45 UK it moves to the next one", () => {
  const next = getNextRehearsal(new Date("2026-07-07T20:45:01Z")); // 21:45:01 BST
  assert.equal(next.start.toISOString(), "2026-07-21T18:45:00.000Z");
  assert.equal(next.isToday, false);
});

test("GMT rehearsal night: still tonight's rehearsal at 21:30 UK (20:45 UTC has passed)", () => {
  const next = getNextRehearsal(new Date("2026-12-08T21:30:00Z")); // 21:30 GMT
  assert.equal(next.start.toISOString(), "2026-12-08T19:45:00.000Z");
  assert.equal(next.isToday, true);
});

test("GMT rehearsal night: just before 21:45 UK it's tonight's rehearsal", () => {
  const next = getNextRehearsal(new Date("2026-12-08T21:44:59Z")); // 21:44:59 GMT
  assert.equal(next.start.toISOString(), "2026-12-08T19:45:00.000Z");
  assert.equal(next.end.toISOString(), "2026-12-08T21:45:00.000Z");
  assert.equal(next.isToday, true);
});

test("GMT rehearsal night: at exactly 21:45 UK it's still tonight's rehearsal", () => {
  const next = getNextRehearsal(new Date("2026-12-08T21:45:00Z"));
  assert.equal(next.start.toISOString(), "2026-12-08T19:45:00.000Z");
  assert.equal(next.isToday, true);
});

test("GMT rehearsal night: just after 21:45 UK it moves to the next one", () => {
  const next = getNextRehearsal(new Date("2026-12-08T21:45:01Z")); // 21:45:01 GMT
  assert.equal(next.start.toISOString(), "2026-12-22T19:45:00.000Z");
  assert.equal(next.isToday, false);
});

test("non-rehearsal day: returns the next rehearsal, not today", () => {
  const next = getNextRehearsal(new Date("2026-12-03T12:00:00Z")); // Thursday
  assert.equal(next.start.toISOString(), "2026-12-08T19:45:00.000Z");
  assert.equal(next.isToday, false);
});

test("isToday uses the UK calendar date, not the UTC date", () => {
  // 00:30 BST on Tuesday 21 July is still Monday 20 July in UTC.
  const earlyTuesday = getNextRehearsal(new Date("2026-07-20T23:30:00Z"));
  assert.equal(earlyTuesday.start.toISOString(), "2026-07-21T18:45:00.000Z");
  assert.equal(earlyTuesday.isToday, true);

  // 00:30 BST on Wednesday 8 July is still Tuesday 7 July in UTC, but the
  // rehearsal is over, so it's not "today".
  const afterMidnight = getNextRehearsal(new Date("2026-07-07T23:30:00Z"));
  assert.equal(afterMidnight.start.toISOString(), "2026-07-21T18:45:00.000Z");
  assert.equal(afterMidnight.isToday, false);
});

test("first rehearsal after the clocks go back is at 19:45 GMT", () => {
  // Clocks went back on Sunday 25 October 2026.
  const next = getNextRehearsal(new Date("2026-10-26T12:00:00Z"));
  assert.equal(next.start.toISOString(), "2026-10-27T19:45:00.000Z");
});

test("before the anchor date: the first rehearsal is 14 April 2026", () => {
  const next = getNextRehearsal(new Date("2026-03-01T12:00:00Z"));
  assert.equal(next.start.toISOString(), "2026-04-14T18:45:00.000Z");
  assert.equal(next.isToday, false);
});

test("display times match the schedule", () => {
  assert.equal(REHEARSAL_START_TIME, "19:45");
  assert.equal(REHEARSAL_END_TIME, "21:45");
});

test("next change: just after 21:45 UK on a rehearsal night (GMT)", () => {
  const now = new Date("2026-12-08T20:00:00Z");
  const change = getNextRehearsalChange(now);
  assert.equal(change.toISOString(), "2026-12-08T21:45:00.001Z");
  // At that moment the card really does move on.
  assert.equal(
    getNextRehearsal(change).start.toISOString(),
    "2026-12-22T19:45:00.000Z",
  );
});

test("next change: just after 21:45 UK on a rehearsal night (BST)", () => {
  const now = new Date("2026-07-07T08:00:00Z");
  assert.equal(
    getNextRehearsalChange(now).toISOString(),
    "2026-07-07T20:45:00.001Z",
  );
});

test("next change: UK midnight at the start of the next rehearsal day", () => {
  // GMT: midnight UK is midnight UTC.
  const gmt = getNextRehearsalChange(new Date("2026-12-03T12:00:00Z"));
  assert.equal(gmt.toISOString(), "2026-12-08T00:00:00.000Z");
  assert.equal(getNextRehearsal(gmt).isToday, true);
  assert.equal(getNextRehearsal(new Date(gmt.getTime() - 1)).isToday, false);

  // BST: midnight UK is 23:00 UTC the day before.
  const bst = getNextRehearsalChange(new Date("2026-07-01T12:00:00Z"));
  assert.equal(bst.toISOString(), "2026-07-06T23:00:00.000Z");
  assert.equal(getNextRehearsal(bst).isToday, true);
});

test("next change: straight after a rehearsal it's midnight before the next one", () => {
  const change = getNextRehearsalChange(new Date("2026-12-08T21:45:00.001Z"));
  assert.equal(change.toISOString(), "2026-12-22T00:00:00.000Z");
});
