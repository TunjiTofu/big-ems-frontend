import type { LeaveType, Setting, Settings } from "@/lib/api/types";

const sample = <T>(value: T): Setting<T> => ({ value, sample: true });

const leaveType = (id: string, name: string, rules: Partial<LeaveType> = {}): LeaveType => ({
  id, name, balance: "none", yearlyDays: null, allowsOverBalance: false, needsReason: false, needsCertificate: false, allowsPastDates: false, ...rules,
});

/** Placeholders from UI guide section 17. None of these is BIG policy. */
export const seedSettings = (): Settings => ({
  calendar: {
    workingWeek: sample({ default: [1, 2, 3, 4, 5] }),
    publicHolidays: sample([
      { date: "2027-01-01", name: "New Year's Day" },
      { date: "2027-03-26", name: "Good Friday" },
      { date: "2027-03-29", name: "Easter Monday" },
    ]),
  },
  leave: {
    types: sample([
      leaveType("annual", "Annual", { balance: "grade" }),
      leaveType("casual", "Casual", { balance: "fixed", yearlyDays: 5 }),
      leaveType("sick", "Sick", { balance: "fixed", yearlyDays: 10, needsCertificate: true, allowsPastDates: true }),
      leaveType("maternity", "Maternity"),
      leaveType("paternity", "Paternity"),
      leaveType("compassionate", "Compassionate", { needsReason: true, allowsPastDates: true }),
      leaveType("study", "Study or exam", { needsReason: true }),
      leaveType("unpaid", "Unpaid", { allowsOverBalance: true, needsReason: true }),
    ]),
    entitlements: sample([
      { grade: "Sample grade A", annualDays: 15 },
      { grade: "Sample grade B", annualDays: 21 },
      { grade: "Sample grade C", annualDays: 28 },
    ]),
    carryOverDays: sample(5),
    certificateAfterDays: sample(2),
    minimumStaffing: sample({ default: 2 }),
  },
  appraisal: {
    split: sample({ kpi: 60, competency: 40 }),
    kpiConversion: sample([
      { fromPercent: 0, score: 1 },
      { fromPercent: 50, score: 2 },
      { fromPercent: 75, score: 3 },
      { fromPercent: 100, score: 4 },
      { fromPercent: 120, score: 5 },
    ]),
    ratingBands: sample([
      { from: 1, label: "Sample band 1" },
      { from: 2, label: "Sample band 2" },
      { from: 3, label: "Sample band 3" },
      { from: 4, label: "Sample band 4" },
    ]),
    annualSplit: sample({ quarters: 70, review: 30 }),
    stageDays: sample(7),
  },
  vouchers: { nextNumber: sample("0054") },
  system: {
    idleSignOutMinutes: sample(30),
    recycleBinDays: sample(30),
    storagePerPersonMb: sample(1024),
    storagePerUnitMb: sample(10240),
    outsideSharing: { value: false, sample: false },
    accessReviewMonths: { value: 3, sample: false },
  },
});
