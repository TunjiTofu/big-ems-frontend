/** The fixed test cases from docs/UI-GUIDE.md section 15. Do not change the expected values. */
import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/format";
import { OWN_REQUEST_REASON, previewRoute } from "@/lib/mock/approval-engine";
import { createStore } from "@/lib/mock/store";
import { competencyScore, kpiScore, overallScore } from "@/modules/appraisals/scoring";
import { countLeaveDays } from "@/modules/leave/working-days";
import { applyCharge, calculateVoucher, priceOn } from "@/modules/vouchers/pricing";

const store = createStore();
const workingWeek = store.settings.calendar.workingWeek.value.default;
const holidays = store.settings.calendar.publicHolidays.value.map((holiday) => holiday.date);

describe("leave", () => {
  it("11–22 Jan 2027 is 10 working days", () => {
    expect(countLeaveDays("2027-01-11", "2027-01-22", { workingWeek, holidays: [] })).toEqual({
      calendarDays: 12, nonWorkingDays: 2, holidays: 0, workingDays: 10,
    });
  });
  it("22 Mar–2 Apr 2027 with two public holidays is 8 working days", () => {
    expect(holidays).toEqual(expect.arrayContaining(["2027-03-26", "2027-03-29"]));
    expect(countLeaveDays("2027-03-22", "2027-04-02", { workingWeek, holidays }).workingDays).toBe(8);
  });
});

it("appraisal example scores 3.8", () => {
  const kpi = kpiScore([{ weight: 40, score: 4 }, { weight: 30, score: 3 }, { weight: 30, score: 5 }]);
  expect(kpi).toBe(4);
  const { split } = store.settings.appraisal;
  expect(overallScore({ kpi, competency: competencyScore([3, 4]) }, split.value)).toBe(3.8);
});

describe("requisition route", () => {
  const route = (amount: number, requesterId = "demo-staff") =>
    previewRoute(store, { module: "requisition", orgNodeId: "supermarket", requesterId, requestType: "purchase", amount });

  it("₦100,000 goes to Unit Manager, then Group Finance", () => {
    expect(route(100_000_00)?.steps.map((step) => step.label)).toEqual(["Unit Manager", "Group Finance"]);
  });
  it("₦100,001 also goes to Group MD", () => {
    expect(route(100_001_00)?.steps.map((step) => step.label)).toEqual(["Unit Manager", "Group Finance", "Group MD"]);
  });
  it("skips a Unit Manager's own step and says why", () => {
    const preview = route(100_000_00, "demo-unit-manager");
    expect(preview?.steps[0]).toMatchObject({ label: "Unit Manager", state: "skipped", person: null, reason: OWN_REQUEST_REASON });
    expect(preview?.steps[1].state).toBe("waiting");
    expect(preview?.canSubmit).toBe(true);
  });
});

describe("guest voucher", () => {
  const items = store.voucherPrices.map((item) => ({ id: item.id, price: priceOn(item.history, "2027-03-11") }));

  it("totals ₦305,000", () => {
    const totals = calculateVoucher(
      {
        checkIn: "2027-03-11",
        checkOut: "2027-03-14",
        rooms: [{ itemId: "senior-deluxe", rooms: 2 }],
        halls: [{ itemId: "conference-room-1", days: 1 }],
        other: [{ itemId: "laundry", amount: 10_000_00 }, { itemId: "transport", amount: 25_000_00 }],
      },
      items,
    );
    expect(totals.nights).toBe(3);
    expect(totals.sections).toMatchObject({ A: 234_000_00, B: 36_000_00, E: 35_000_00 });
    expect(formatMoney(totals.grandTotal)).toBe("₦305,000");
  });
  it("refuses a ₦6,000 charge with ₦5,000 left and offers two choices", () => {
    expect(applyCharge(5_000_00, 6_000_00)).toEqual({
      accepted: false, balance: 5_000_00, shortBy: 1_000_00, choices: ["request_top_up", "guest_pays"],
    });
    expect(applyCharge(5_000_00, 5_000_00)).toEqual({ accepted: true, balance: 0 });
  });
});
