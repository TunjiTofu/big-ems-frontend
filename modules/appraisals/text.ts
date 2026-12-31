import type { AppraisalTask } from "@/lib/api/types";
import { type CalendarDate, daysBetween } from "@/lib/dates";
import { formatNumber } from "@/lib/format";

/** "5 days left", "Due today" or "3 days late". */
export function daysLeft(dueDate: CalendarDate, today: CalendarDate): string {
  const days = daysBetween(today, dueDate);
  if (days === 0) return "Due today";
  const count = `${formatNumber(Math.abs(days))} ${Math.abs(days) === 1 ? "day" : "days"}`;
  return days > 0 ? `${count} left` : `${count} late`;
}

/** Who has to act: "you", "Halima Ibekwusi, Manager" or "Group HR". */
export function holderText({ waitsOn, isYourTurn }: Pick<AppraisalTask, "waitsOn" | "isYourTurn">): string {
  if (!waitsOn) return "Nobody";
  if (isYourTurn) return "you";
  return waitsOn.name ? `${waitsOn.name}, ${waitsOn.role}` : waitsOn.role;
}
