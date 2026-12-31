import type { ApprovalModule, CorrectionRequest, LeavePlanStatus, Notification, NotificationEvent } from "@/lib/api/types";
import { type CalendarDate, addDays, todayInLagos } from "@/lib/dates";
import type { MockStore } from "@/lib/mock/store";

const HOUR = 3_600_000;

export type MockNotification = Notification & { personId: string };
export type MockLeaveBalance = { personId: string; typeId: string; taken: number };
export type MockDelegation = { id: string; personId: string; deputyId: string; startDate: CalendarDate; endDate: CalendarDate; modules: ApprovalModule[] };
export type MockNotice = { id: string; title: string; body: string; publishedAt: string; org_node_id: string };
export type MockCorrection = CorrectionRequest & { personId: string };

/** Annual leave taken before BIG-EMS, varied so that the figures differ. Every third person has taken none. */
export const seedOpeningLeave = (store: MockStore): MockLeaveBalance[] =>
  store.people.filter((person) => person.staffNo !== null).map((person, index) => ({ personId: person.id, typeId: "annual", taken: index % 3 }));

/** People plan the year ahead from November. */
export function planYearOf(today: CalendarDate): number {
  const [year, month] = today.split("-").map(Number);
  return month >= 11 ? year + 1 : year;
}
export type MockLeavePlan = { id: string; personId: string; start: CalendarDate; end: CalendarDate; status: LeavePlanStatus; comment: string | null; decidedById: string | null };

export function seedLeavePlans(now: Date): MockLeavePlan[] {
  const year = planYearOf(todayInLagos(now));
  const plan = (id: string, personId: string, start: string, end: string, rest: Partial<MockLeavePlan> = {}): MockLeavePlan => ({
    id, personId, start: `${year}-${start}`, end: `${year}-${end}`, status: "proposed", comment: null, decidedById: null, ...rest,
  });
  return [
    plan("PL-0001", "demo-staff", "08-09", "08-13"),
    plan("PL-0002", "staff-sm-sales-floor-2", "08-11", "08-20"),
    plan("PL-0003", "demo-staff", "11-15", "11-18", { status: "agreed", decidedById: "demo-supervisor" }),
    plan("PL-0004", "staff-sm-checkout-1", "07-05", "07-16"),
    plan("PL-0005", "staff-gh-front-desk-1", "06-07", "06-18", { status: "change_requested", decidedById: "demo-guest-house-manager", comment: "June is our busiest month. Please choose another." }),
    plan("PL-0006", "supervisor-rs-kitchen", "09-06", "09-17"),
    plan("PL-0007", "demo-supervisor", "08-16", "08-27"),
  ];
}

/** Nobody has a deputy at the start. Group HR or the Group MD assigns one. */
export const seedDelegations = (now: Date): MockDelegation[] => {
  const today = todayInLagos(now);
  return [{ id: "DG-0001", personId: "demo-unit-manager", deputyId: "demo-supervisor", startDate: addDays(today, -14), endDate: addDays(today, -10), modules: ["leave", "requisition"] }];
};

export const seedNotices = (now: Date): MockNotice[] => {
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR).toISOString();
  return [
    { id: "notice-1", title: "Sample notice: BIG-EMS is being tested", body: "The people and requests you see here are not real.", publishedAt: at(6), org_node_id: "big" },
    { id: "notice-2", title: "Sample notice: tell us what is unclear", body: "Write down any screen or word that confuses you and pass it to the project team.", publishedAt: at(50), org_node_id: "big" },
    { id: "notice-3", title: "Sample notice for the Guest house", body: "Only people in the Guest house, and those who manage it, can see this notice.", publishedAt: at(74), org_node_id: "guest-house" },
    { id: "notice-4", title: "Sample notice: check your details", body: "Open your profile and ask for a correction if anything is wrong.", publishedAt: at(120), org_node_id: "big" },
    { id: "notice-5", title: "Sample notice for university departments", body: "Only university departments can see this notice.", publishedAt: at(30), org_node_id: "university" },
  ];
};

export function seedNotifications(now: Date): MockNotification[] {
  let count = 0;
  const add = (personId: string, hoursAgo: number, event: NotificationEvent, title: string, href: string, read = true): MockNotification => ({
    id: `N-${String((count += 1)).padStart(4, "0")}`,
    personId, event, title, href, read,
    at: new Date(now.getTime() - hoursAgo * HOUR).toISOString(),
  });
  const waiting = (personId: string, hoursAgo: number, kind: string, id: string, read = true) =>
    add(personId, hoursAgo, "approval_waiting", `${kind} ${id} needs your approval`, `/approvals?item=${id}`, read);
  return [
    add("demo-staff", 26, "request_decided", "Requisition RQ-0028 was returned to you for changes", "/requisitions/RQ-0028", false),
    add("demo-staff", 30, "appraisal_due", "Your self-review is due soon", "/appraisals"),
    add("demo-staff", 190, "request_decided", "Requisition RQ-0027 was declined", "/requisitions/RQ-0027"),
    add("demo-staff", 1440, "request_decided", "Leave request LV-0015 was approved", "/leave/LV-0015"),
    add("demo-supervisor", 210, "requisition_update", "Cash advance RQ-0019 is overdue. Retire it with your receipts", "/requisitions/RQ-0019"),
    waiting("demo-supervisor", 20, "Leave request", "LV-0022", false),
    waiting("demo-supervisor", 61, "Leave request", "LV-0021"),
    waiting("demo-unit-manager", 5, "Requisition", "RQ-0029", false),
    waiting("demo-unit-manager", 28, "Requisition", "RQ-0030"),
    waiting("demo-unit-manager", 52, "Leave request", "LV-0023"),
    waiting("demo-guest-house-manager", 9, "Leave request", "LV-0024", false),
    add("demo-hr", 40, "leave_update", "Someone is late back from leave: request LV-0010", "/leave/team?tab=late", false),
    waiting("demo-hr", 14, "Leave request", "LV-0026", false),
    waiting("demo-hr", 30, "Leave request", "LV-0025"),
    add("demo-finance", 47, "requisition_update", "Cash advance RQ-0020 was retired and needs checking", "/requisitions/RQ-0020", false),
    waiting("demo-finance", 12, "Requisition", "RQ-0032", false),
    waiting("demo-finance", 55, "Requisition", "RQ-0031"),
    waiting("demo-md", 33, "Leave request", "LV-0027", false),
    waiting("demo-md", 44, "Requisition", "RQ-0033"),
    waiting("demo-store", 18, "Requisition", "RQ-0034", false),
    add("demo-guest-house-manager", 3, "approval_waiting", "Guest voucher GV-0049 needs its rooms confirmed", "/approvals?item=GV-0049", false),
    waiting("demo-hod", 7, "Guest voucher", "GV-0053", false),
    waiting("demo-dean", 16, "Guest voucher", "GV-0052", false),
    waiting("demo-director", 22, "Guest voucher", "GV-0051", false),
    waiting("demo-president", 31, "Guest voucher", "GV-0050", false),
    add("demo-requester", 90, "request_decided", "Guest voucher GV-0047 was returned to you for changes", "/vouchers/GV-0047", false),
    add("demo-requester", 210, "request_decided", "Guest voucher GV-0046 was declined", "/vouchers/GV-0046"),
  ];
}
