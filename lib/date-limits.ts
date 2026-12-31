import { z } from "zod";
import { type CalendarDate, addDays, todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";

/** The first and last date a field takes. Both count. */
export type DateLimits = { min?: CalendarDate | null; max?: CalendarDate | null };

/** Why a date is outside its limits, or null. Things that have happened take `max` today. */
export function dateProblem(date: CalendarDate, { min, max }: DateLimits, now?: CalendarDate): string | null {
  // Read the clock only for a date that is refused, so that a page without limits can be built ahead of time.
  if (!(max && date > max) && !(min && date < min)) return null;
  const today = now ?? todayInLagos();
  if (max && date > max) {
    const choice = max === today ? "today" : formatDate(max);
    return date > today && max >= addDays(today, -1) && max <= today ? `This date is in the future. Choose ${choice} or earlier.` : `This date is too late. Choose ${choice} or earlier.`;
  }
  if (min && date < min) {
    const choice = min === today ? "today" : formatDate(min);
    // With a `max` as well, dates in the past are what the field is for.
    return min === today && !max ? `This date is in the past. Choose ${choice} or later.` : `This date is too early. Choose ${choice} or later.`;
  }
  return null;
}

/** For a form: a date that has to be filled in and stay inside its limits. */
export const dateWithin = (missing: string, limits: DateLimits) =>
  z.string({ error: missing }).superRefine((date, context) => {
    const problem = dateProblem(date, limits);
    if (problem) context.addIssue({ code: "custom", message: problem });
  });
