export interface EventDates {
  date: Date;
  endDate?: Date;
}

// Advertised event times are wall-clock UK time; formatting with an explicit
// timeZone keeps them correct for every visitor and the build machine,
// regardless of BST/GMT, matching NextRehearsal.astro's approach.
const UK_TIME_ZONE = "Europe/London";

export function isPastEvent(
  event: EventDates,
  now: Date = new Date(),
): boolean {
  const end = event.endDate ?? event.date;
  return end.valueOf() < now.valueOf();
}

export function compareByDateAsc(a: EventDates, b: EventDates): number {
  return a.date.valueOf() - b.date.valueOf();
}

export function compareByDateDesc(a: EventDates, b: EventDates): number {
  return b.date.valueOf() - a.date.valueOf();
}

export function formatEventDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: UK_TIME_ZONE,
  });
}

export function formatEventTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: UK_TIME_ZONE,
  });
}
