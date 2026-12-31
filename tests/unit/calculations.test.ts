import { expect, it } from "vitest";
import { kpiScore } from "@/modules/appraisals/scoring";
import { countLeaveDays } from "@/modules/leave/working-days";
import { NoPriceError, calculateVoucher, priceOn } from "@/modules/vouchers/pricing";

const change = (amount: number, validFrom: string) => ({ amount, validFrom, changedBy: "Test", changedAt: "2027-01-01T00:00:00Z" });

it("does not count a holiday that falls on a day off", () => {
  expect(countLeaveDays("2027-01-15", "2027-01-18", { workingWeek: [1, 2, 3, 4, 5], holidays: ["2027-01-16"] }))
    .toEqual({ calendarDays: 4, nonWorkingDays: 2, holidays: 0, workingDays: 2 });
});
it("follows the unit's own working week", () => {
  expect(countLeaveDays("2027-01-11", "2027-01-17", { workingWeek: [7, 1, 2, 3, 4], holidays: [] }).workingDays).toBe(5);
});
it("refuses leave that ends before it starts", () => {
  expect(() => countLeaveDays("2027-01-12", "2027-01-11", { workingWeek: [1], holidays: [] })).toThrow(RangeError);
});
it("refuses KPI weights that do not total 100%", () => {
  expect(() => kpiScore([{ weight: 90, score: 4 }])).toThrow(RangeError);
});
it("uses the price in force on the date", () => {
  const history = [change(100, "2027-01-01"), change(300, "2027-03-01"), change(200, "2027-02-01"), change(250, "2027-02-01")];
  expect(priceOn(history, "2026-12-31")).toBeNull();
  expect(priceOn(history, "2027-01-31")).toBe(100);
  expect(priceOn(history, "2027-02-10")).toBe(250);
  expect(priceOn(history, "2027-03-01")).toBe(300);
});
it("refuses an item with no price", () => {
  expect(() => calculateVoucher(
    { checkIn: "2027-01-01", checkOut: "2027-01-02", meals: [{ itemId: "lunch", people: 1, days: 1 }] },
    [{ id: "lunch", price: null }],
  )).toThrow(NoPriceError);
});
