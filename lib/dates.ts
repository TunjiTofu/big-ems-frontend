/** Calendar dates are plain `YYYY-MM-DD` strings. They are never shifted by time zone. */
export type CalendarDate = string;

export const TIME_ZONE = "Africa/Lagos";
const DAY_MS = 86_400_000;

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function toDayNumber(date: CalendarDate): number {
  if (!isCalendarDate(date)) throw new RangeError(`Not a calendar date: ${date}`);
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

function fromDayNumber(day: number): CalendarDate {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Whole days from `start` to `end`. The same date gives 0. */
export function daysBetween(start: CalendarDate, end: CalendarDate): number {
  return toDayNumber(end) - toDayNumber(start);
}

/** Every date from `start` to `end`, including both. Empty if `end` is before `start`. */
export function eachDate(start: CalendarDate, end: CalendarDate): CalendarDate[] {
  const length = Math.max(0, daysBetween(start, end) + 1);
  return Array.from({ length }, (_, index) => addDays(start, index));
}

/** ISO weekday: 1 is Monday, 7 is Sunday. */
export function isoWeekday(date: CalendarDate): number {
  return new Date(toDayNumber(date) * DAY_MS).getUTCDay() || 7;
}

// Made once: making a formatter is far slower than using it.
const lagosDay = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's calendar date in West Africa Time. */
export function todayInLagos(now: Date = new Date()): CalendarDate {
  const parts = lagosDay.formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

/** Reads a typed date: `11 Jan 2027`, `11/01/2027`, `11-1-2027` or `2027-01-11`. Day comes first. */
export function parseTypedDate(input: string): CalendarDate | null {
  const text = input.trim().toLowerCase().replace(/,/g, "");
  if (isCalendarDate(text)) return text;
  const match =
    /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(text) ?? /^(\d{1,2})[ -]?([a-z]{3,9})[ -]?(\d{4})$/.exec(text);
  if (!match) return null;
  const [, day, monthText, year] = match;
  const month = /^\d/.test(monthText)
    ? Number(monthText)
    : MONTH_NAMES.findIndex((name) => name.startsWith(monthText)) + 1;
  const date = `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isCalendarDate(date) ? date : null;
}
