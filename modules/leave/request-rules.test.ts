import { describe, expect, it } from "vitest";
import type { LeaveFormInfo } from "@/lib/api/types";
import { seedSettings } from "@/lib/mock/seed/settings";
import { type LeaveValues, checkLeaveRequest, workingSentence } from "./request-rules";

const { calendar, leave } = seedSettings();
const info: LeaveFormInfo = {
  types: leave.types.value,
  balances: [
    { typeId: "annual", name: "Annual", entitled: 28, taken: 5, pending: 2, remaining: 23, sample: true },
    { typeId: "sick", name: "Sick", entitled: 10, taken: 0, pending: 0, remaining: 10, sample: true },
  ],
  booked: [{ id: "LV-0001", start: "2027-02-01", end: "2027-02-05" }],
  workingWeek: calendar.workingWeek.value.default,
  holidays: calendar.publicHolidays.value,
  isReliefRequired: false,
  certificateAfterDays: 2,
  sample: true,
};
const today = "2026-12-27";
const check = (values: Partial<LeaveValues>, more: Partial<LeaveFormInfo> = {}) =>
  checkLeaveRequest({ typeId: "annual", start: "2027-01-11", end: "2027-01-22", reason: "", reliefOfficerId: null, contact: "", attachments: [], ...values }, { ...info, ...more }, today);

describe("a leave request", () => {
  it("says how the days are counted and what is left", () => {
    const { days, balanceAfter, errors } = check({});
    expect(workingSentence(days!, info.workingWeek)).toBe("12 calendar days − 2 weekend days = 10 working days.");
    expect(balanceAfter).toBe(11);
    expect(errors).toEqual({});
  });
  it("leaves public holidays out", () => {
    const { days } = check({ start: "2027-03-22", end: "2027-04-02" });
    expect(workingSentence(days!, info.workingWeek)).toBe("12 calendar days − 2 weekend days − 2 public holidays = 8 working days.");
  });
  it("counts days that wait for approval against the balance, and offers unpaid leave", () => {
    const over = check({ start: "2027-04-05", end: "2027-05-07" });
    expect(over.isOverBalance).toBe(true);
    expect(over.errors.typeId).toMatch(/^You have 21 days of annual leave left, after 2 days already waiting for approval\. These dates use 25\..*unpaid leave\.$/);
    expect(check({ typeId: "unpaid", reason: "Travel", start: "2027-04-05", end: "2027-05-07" }).errors).toEqual({});
  });
  it("refuses dates that overlap, are in the past, run backwards or have no working day", () => {
    expect(check({ start: "2027-01-28", end: "2027-02-01" }).errors.start).toMatch(/overlap your leave request LV-0001/);
    expect(check({ start: "2026-12-21", end: "2026-12-22" }).errors.start).toMatch(/in the past/);
    expect(check({ typeId: "sick", start: "2026-12-21", end: "2026-12-22" }).errors).toEqual({});
    expect(check({ start: "2027-01-22", end: "2027-01-11" }).errors.end).toMatch(/before the start date/);
    expect(check({ start: "2027-01-16", end: "2027-01-17" }).errors.end).toMatch(/no working days/);
  });
  it("needs a certificate for long sick leave, a reason for some types and relief in shift units", () => {
    expect(check({ typeId: "sick", start: "2027-01-11", end: "2027-01-12" }).certificateNeeded).toBe(false);
    const sick = { typeId: "sick", start: "2027-01-11", end: "2027-01-13" };
    expect(check(sick).errors.attachments).toMatch(/needs a medical certificate/);
    expect(check({ ...sick, attachments: [{ id: "1", name: "certificate.pdf" }] }).errors).toEqual({});
    expect(check({ typeId: "study" }).errors.reason).toMatch(/Write a reason/);
    expect(check({}, { isReliefRequired: true }).errors.reliefOfficerId).toMatch(/works in shifts/);
  });
});
