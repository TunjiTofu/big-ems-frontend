import { type CalendarDate, daysBetween, eachDate, isoWeekday } from "@/lib/dates";

export type WorkingDayRules = {
  /** ISO weekdays worked: 1 is Monday, 7 is Sunday. A setting per unit. */
  workingWeek: readonly number[];
  holidays: readonly CalendarDate[];
};

export type LeaveDayCount = {
  calendarDays: number;
  nonWorkingDays: number;
  /** Holidays that fall on what would have been a working day. */
  holidays: number;
  workingDays: number;
};

export function countLeaveDays(
  start: CalendarDate,
  end: CalendarDate,
  { workingWeek, holidays }: WorkingDayRules,
): LeaveDayCount {
  if (daysBetween(start, end) < 0) throw new RangeError("The end date is before the start date.");
  const dates = eachDate(start, end);
  const weekdays = dates.filter((date) => workingWeek.includes(isoWeekday(date)));
  const holidaySet = new Set(holidays);
  const holidayCount = weekdays.filter((date) => holidaySet.has(date)).length;
  return {
    calendarDays: dates.length,
    nonWorkingDays: dates.length - weekdays.length,
    holidays: holidayCount,
    workingDays: weekdays.length - holidayCount,
  };
}
