import { type CalendarDate, addDays, isoWeekday, todayInLagos } from "@/lib/dates";

export const monthOf = (date: CalendarDate) => date.slice(0, 7);

/** `?month=2027-01`, or this month. */
export function readMonth(params: URLSearchParams): string {
  const month = params.get("month") ?? "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : monthOf(todayInLagos());
}
export const nextMonth = (month: string) => monthOf(addDays(`${month}-01`, 31));
export const previousMonth = (month: string) => monthOf(addDays(`${month}-01`, -1));

/** Whole weeks from Monday that cover the month. */
export function weeksOf(month: string): CalendarDate[][] {
  const first = `${month}-01`;
  const last = addDays(`${nextMonth(month)}-01`, -1);
  const weeks: CalendarDate[][] = [];
  for (let monday = addDays(first, 1 - isoWeekday(first)); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, day) => addDays(monday, day)));
  }
  return weeks;
}
