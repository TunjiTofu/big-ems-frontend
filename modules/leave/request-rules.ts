import type { LeaveFormInfo, LeaveInput, LeaveType } from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";
import { formatDate, formatDateRange, formatNumber } from "@/lib/format";
import { type LeaveDayCount, countLeaveDays } from "./working-days";

export type LeaveValues = Omit<LeaveInput, "start" | "end"> & { start: CalendarDate | null; end: CalendarDate | null };
export type LeaveField = "typeId" | "start" | "end" | "reason" | "reliefOfficerId" | "contact" | "attachments";
export type LeaveCheck = {
  days: LeaveDayCount | null;
  /** Days left after this request and those still waiting for a decision. Null when no balance is kept. */
  balanceAfter: number | null;
  isOverBalance: boolean;
  certificateNeeded: boolean;
  errors: Partial<Record<LeaveField, string>>;
};

export const plural = (count: number, word: string, many = `${word}s`) => `${formatNumber(count)} ${Math.abs(count) === 1 ? word : many}`;
export const leaveTypeName = (name: string) => `${name.toLowerCase()} leave`;

/** The rules of a leave request, in one place: the form shows them early and the API has the last word. */
export function checkLeaveRequest(values: LeaveValues, info: LeaveFormInfo, today: CalendarDate): LeaveCheck {
  const errors: LeaveCheck["errors"] = {};
  const type = info.types.find((item) => item.id === values.typeId);
  const { start, end } = values;
  const days = start && end && end >= start ? countLeaveDays(start, end, { workingWeek: info.workingWeek, holidays: info.holidays.map((holiday) => holiday.date) }) : null;

  if (!type) errors.typeId = "Choose a type of leave.";
  if (!start) errors.start = "Enter a start date.";
  if (!end) errors.end = "Enter an end date.";
  if (start && end && end < start) errors.end = "The end date is before the start date. Choose a later end date.";
  if (start && type && !type.allowsPastDates && start < today) errors.start = `The start date is in the past. Choose ${formatDate(today)} or later.`;
  if (days?.workingDays === 0) errors.end = "There are no working days between these dates. Choose other dates.";

  const overlap = days && info.booked.find((other) => other.start <= end! && other.end >= start!);
  if (overlap) errors.start = `These dates overlap your leave request ${overlap.id}, ${formatDateRange(overlap.start, overlap.end)}. Choose other dates.`;

  const { balanceAfter, isOverBalance, message } = checkBalance(type, days, info);
  if (message) errors.typeId = message;

  const certificateNeeded = Boolean(type?.needsCertificate && days && days.workingDays > info.certificateAfterDays);
  if (certificateNeeded && values.attachments.length === 0) {
    errors.attachments = `${type!.name} leave of more than ${plural(info.certificateAfterDays, "working day")} needs a medical certificate. Add a photo or file of it.`;
  }
  if (type?.needsReason && !values.reason.trim()) errors.reason = `Write a reason. ${type.name} leave needs one.`;
  if (values.reason.length > 1000) errors.reason = "Shorten the reason to 1,000 characters or fewer.";
  if (values.contact.length > 200) errors.contact = "Shorten this to 200 characters or fewer.";
  if (info.isReliefRequired && !values.reliefOfficerId) errors.reliefOfficerId = "Choose who covers your shifts. Your unit works in shifts, so it needs a relief officer.";

  return { days, balanceAfter, isOverBalance, certificateNeeded, errors };
}

function checkBalance(type: LeaveType | undefined, days: LeaveDayCount | null, info: LeaveFormInfo) {
  const balance = type && info.balances.find((item) => item.typeId === type.id);
  if (!type || !days || !balance) return { balanceAfter: null, isOverBalance: false, message: null };
  const free = balance.remaining - balance.pending;
  const balanceAfter = free - days.workingDays;
  if (balanceAfter >= 0 || type.allowsOverBalance) return { balanceAfter, isOverBalance: false, message: null };
  const waiting = balance.pending > 0 ? `, after ${plural(balance.pending, "day")} already waiting for approval` : "";
  return {
    balanceAfter,
    isOverBalance: true,
    message: `You have ${plural(Math.max(0, free), "day")} of ${leaveTypeName(type.name)} left${waiting}. These dates use ${formatNumber(days.workingDays)}. Choose fewer days, or ask for unpaid leave.`,
  };
}

const WEEKDAYS = "1,2,3,4,5";

/** "12 calendar days − 2 weekend days = 10 working days." */
export function workingSentence({ calendarDays, nonWorkingDays, holidays, workingDays }: LeaveDayCount, workingWeek: readonly number[]): string {
  const rest = [...workingWeek].sort().join() === WEEKDAYS ? "weekend day" : "rest day";
  return [
    plural(calendarDays, "calendar day"),
    nonWorkingDays > 0 && ` − ${plural(nonWorkingDays, rest)}`,
    holidays > 0 && ` − ${plural(holidays, "public holiday")}`,
    ` = ${plural(workingDays, "working day")}.`,
  ].filter(Boolean).join("");
}
