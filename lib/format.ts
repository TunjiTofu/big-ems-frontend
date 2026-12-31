import { type CalendarDate, TIME_ZONE, isCalendarDate } from "@/lib/dates";

const NAIRA = "₦";
const MINUS = "−";
// Fixed month names: browsers disagree on some, for example "Sep" and "Sept".
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-NG").format(value);
}

/** `30500000` → `₦305,000`. Kobo show only when they are not zero. */
export function formatMoney(kobo: number): string {
  if (!Number.isSafeInteger(kobo)) throw new RangeError("Money must be a whole number of kobo.");
  const absolute = Math.abs(kobo);
  const rest = absolute % 100;
  const naira = formatNumber((absolute - rest) / 100);
  const decimals = rest === 0 ? "" : `.${String(rest).padStart(2, "0")}`;
  return `${kobo < 0 ? MINUS : ""}${NAIRA}${naira}${decimals}`;
}

/** Reads typed naira into kobo without floating point. Returns null if it is not a valid amount. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const kobo = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(kobo) ? kobo : null;
}

function dateParts(date: CalendarDate) {
  if (!isCalendarDate(date)) throw new RangeError(`Not a calendar date: ${date}`);
  const [year, month, day] = date.split("-").map(Number);
  return { year, month: MONTHS[month - 1], day };
}

/** `2027-01-11` → `11 Jan 2027`. */
export function formatDate(date: CalendarDate): string {
  const { day, month, year } = dateParts(date);
  return `${day} ${month} ${year}`;
}

/** "2027-01" as "January 2027". */
export const formatMonth = (month: string): string => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

/** `11–22 Jan 2027`, `28 Jan – 3 Feb 2027` or `28 Dec 2026 – 3 Jan 2027`. */
export function formatDateRange(start: CalendarDate, end: CalendarDate): string {
  if (start === end) return formatDate(start);
  const from = dateParts(start);
  const to = dateParts(end);
  if (from.year !== to.year) return `${formatDate(start)} – ${formatDate(end)}`;
  if (from.month !== to.month) return `${from.day} ${from.month} – ${formatDate(end)}`;
  return `${from.day}–${formatDate(end)}`;
}

/** A UTC timestamp shown in West Africa Time: `11 Jan 2027, 14:05`. */
export function formatDateTime(timestamp: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${Number(get("day"))} ${MONTHS[Number(get("month")) - 1]} ${get("year")}, ${get("hour")}:${get("minute")}`;
}

/** `10:42`, in West Africa Time. */
export const formatTime = (timestamp: string | Date): string => formatDateTime(timestamp).slice(-5);

/** Relative wording for the last 24 hours only; otherwise the exact date and time. */
export function formatRelativeTime(timestamp: string | Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(timestamp).getTime()) / 60_000);
  if (minutes < 0 || minutes >= 24 * 60) return formatDateTime(timestamp);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}

/** How long something has taken, in its largest whole unit: `3 days`, `5 hours`. */
export function formatDuration(milliseconds: number): string {
  const minutes = Math.max(0, Math.floor(milliseconds / 60_000));
  const [value, unit] =
    minutes >= 24 * 60
      ? [Math.floor(minutes / (24 * 60)), "day"]
      : minutes >= 60
        ? [Math.floor(minutes / 60), "hour"]
        : [minutes, "minute"];
  return value === 0 ? "less than a minute" : `${value} ${unit}${value === 1 ? "" : "s"}`;
}
