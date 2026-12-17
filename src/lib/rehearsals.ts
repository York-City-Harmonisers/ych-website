import { UK_TIME_ZONE } from "./events.ts";

// Fortnightly rehearsals, in UK wall-clock time. The anchor is a UK calendar
// date (Tuesday 14 April 2026), not an instant, so the schedule doesn't drift
// when the clocks change.
const ANCHOR = { year: 2026, month: 4, day: 14 };
const INTERVAL_DAYS = 14;
const START = { hour: 19, minute: 45 };
const END = { hour: 21, minute: 45 };

/**
 * Rehearsal nights that are cancelled (e.g. holidays), as UK "YYYY-MM-DD"
 * dates. The "Next rehearsal" card skips these and shows the one after. Old
 * dates can stay here; they have no effect once they've passed.
 */
export const CANCELLED_REHEARSALS: readonly string[] = [
  "2026-12-22", // Christmas break
];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Rehearsal start and end as UK wall-clock "HH:MM" strings, for display. */
export const REHEARSAL_START_TIME = `${pad(START.hour)}:${pad(START.minute)}`;
export const REHEARSAL_END_TIME = `${pad(END.hour)}:${pad(END.minute)}`;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface Rehearsal {
  /** Start of the rehearsal (19:45 UK time). */
  start: Date;
  /** End of the rehearsal (21:45 UK time). */
  end: Date;
  /** True if the rehearsal is on the same UK calendar date as `now`. */
  isToday: boolean;
}

export interface CalendarDate {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
}

const ukPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: UK_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
});

function ukParts(date: Date) {
  const parts: Record<string, number> = {};
  for (const { type, value } of ukPartsFormatter.formatToParts(date)) {
    if (type !== "literal") parts[type] = Number(value);
  }
  return parts as Record<
    "year" | "month" | "day" | "hour" | "minute" | "second",
    number
  >;
}

/** The UK calendar date of an instant. */
function ukDate(date: Date): CalendarDate {
  const { year, month, day } = ukParts(date);
  return { year, month, day };
}

/** Days since 1970-01-01 for a calendar date, ignoring time zones. */
function dayNumber({ year, month, day }: CalendarDate): number {
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

function fromDayNumber(n: number): CalendarDate {
  const d = new Date(n * MS_PER_DAY);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/** UK offset from UTC, in ms, at the given instant (0 in GMT, 1h in BST). */
function ukOffsetMs(date: Date): number {
  const p = ukParts(date);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant at which UK clocks show the given date and time. */
export function ukWallTime(
  date: CalendarDate,
  hour: number,
  minute: number,
): Date {
  const naive = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  // Correct by the offset, then re-check it in case the first guess landed on
  // the other side of a clock change.
  let result = naive - ukOffsetMs(new Date(naive));
  result = naive - ukOffsetMs(new Date(result));
  return new Date(result);
}

function isoDate({ year, month, day }: CalendarDate): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function rehearsalOn(date: CalendarDate, isToday: boolean): Rehearsal {
  return {
    start: ukWallTime(date, START.hour, START.minute),
    end: ukWallTime(date, END.hour, END.minute),
    isToday,
  };
}

/**
 * The next rehearsal that hasn't finished yet at `now`, skipping any dates in
 * `cancelled` ("YYYY-MM-DD", UK dates). A rehearsal in progress counts up to
 * and including 21:45 UK time, like `isPastEvent`. Works in UK time whatever
 * the visitor's time zone.
 */
export function getNextRehearsal(
  now: Date = new Date(),
  cancelled: readonly string[] = CANCELLED_REHEARSALS,
): Rehearsal {
  const todayNumber = dayNumber(ukDate(now));
  const anchorNumber = dayNumber(ANCHOR);
  const sinceAnchor = todayNumber - anchorNumber;

  let candidate: number;
  if (sinceAnchor < 0) {
    candidate = anchorNumber;
  } else {
    candidate =
      todayNumber +
      ((INTERVAL_DAYS - (sinceAnchor % INTERVAL_DAYS)) % INTERVAL_DAYS);
    // Tonight's rehearsal has finished: move on to the next one.
    if (
      candidate === todayNumber &&
      now.getTime() >
        ukWallTime(fromDayNumber(candidate), END.hour, END.minute).getTime()
    ) {
      candidate += INTERVAL_DAYS;
    }
  }

  const skip = new Set(cancelled);
  while (skip.has(isoDate(fromDayNumber(candidate)))) {
    candidate += INTERVAL_DAYS;
  }

  return rehearsalOn(fromDayNumber(candidate), candidate === todayNumber);
}
