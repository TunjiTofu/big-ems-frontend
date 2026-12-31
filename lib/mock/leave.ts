import type { LeaveAction, LeaveBalance, LeaveItem, LeaveReturn, RequestStatus } from "@/lib/api/types";
import { type CalendarDate, addDays, eachDate, todayInLagos } from "@/lib/dates";
import { type LeaveInfo, type MockRequest, countDays, toItem } from "@/lib/mock/requests";
import { isRequisition, requisitionStatus } from "@/lib/mock/requisitions";
import type { Session } from "@/lib/mock/http";
import { type MockStore, findPerson, orgPath, toRef } from "@/lib/mock/store";
import { isVoucher, voucherStatus } from "@/lib/mock/vouchers";

export type MockLeave = MockRequest & { info: LeaveInfo };
export const isLeave = (request: MockRequest): request is MockLeave => request.info.kind === "leave";
export const leaveRequests = (store: MockStore): MockLeave[] => store.requests.filter(isLeave);

/** The last day away: the day before the return date when the person was recalled. */
export const lastDayOf = ({ end, recall }: LeaveInfo): CalendarDate => (recall ? addDays(recall.returnOn, -1) : end);

/** Working days that count against the balance. */
export function daysUsed(store: MockStore, { org_node_id, info }: MockLeave): number {
  const last = lastDayOf(info);
  return last < info.start ? 0 : countDays(store, org_node_id, info.start, last).workingDays;
}

/** Dates move approved leave on: approved, on leave, awaiting resumption, completed. */
export function statusOf(request: MockRequest, today = todayInLagos()): RequestStatus {
  if (isRequisition(request)) return requisitionStatus(request, today);
  if (isVoucher(request)) return voucherStatus(request, today);
  if (!isLeave(request) || request.status !== "approved") return request.status;
  if (request.info.returnedOn) return "completed";
  if (today < request.info.start) return "approved";
  return today <= lastDayOf(request.info) ? "on_leave" : "awaiting_resumption";
}

export const isAway = (request: MockRequest): request is MockLeave => isLeave(request) && request.status === "approved";

function nextWorkingDay(store: MockStore, orgNodeId: string, after: CalendarDate): CalendarDate {
  const dates = eachDate(addDays(after, 1), addDays(after, 60));
  return dates.find((date) => countDays(store, orgNodeId, date, date).workingDays === 1) ?? addDays(after, 1);
}

export function returnOf(store: MockStore, request: MockLeave, today = todayInLagos()): LeaveReturn | null {
  if (request.status !== "approved") return null;
  const { info, org_node_id } = request;
  const expectedOn = nextWorkingDay(store, org_node_id, lastDayOf(info));
  const back = info.returnedOn ?? today;
  return {
    expectedOn,
    returnedOn: info.returnedOn,
    confirmedBy: toRef(store, info.returnConfirmedById)?.name ?? null,
    // The day of return itself is not a day late.
    lateDays: back > expectedOn ? countDays(store, org_node_id, expectedOn, addDays(back, -1)).workingDays : 0,
  };
}

const WAITING: RequestStatus[] = ["awaiting_approval", "returned"];

/**
 * Worked out from the requests each time, so a cancelled or shortened leave gives its days back.
 * One running figure: leave years and carry-over wait for BIG's policy.
 */
export function balancesOf(store: MockStore, personId: string, exceptId?: string): LeaveBalance[] {
  const person = findPerson(store, personId);
  if (!person || person.staffNo === null) return [];
  const { types, entitlements } = store.settings.leave;
  const own = leaveRequests(store).filter((request) => request.requesterId === personId && request.id !== exceptId);
  return types.value.flatMap((type) => {
    if (type.balance === "none") return [];
    const entitled = type.balance === "fixed" ? (type.yearlyDays ?? 0) : (entitlements.value.find((item) => item.grade === person.grade)?.annualDays ?? 0);
    const sum = (requests: MockLeave[]) => requests.reduce((total, request) => total + daysUsed(store, request), 0);
    const ofType = own.filter((request) => request.info.typeId === type.id);
    const opening = store.openingLeave.find((item) => item.personId === personId && item.typeId === type.id)?.taken ?? 0;
    const taken = opening + sum(ofType.filter((request) => request.status === "approved"));
    const pending = sum(ofType.filter((request) => WAITING.includes(request.status)));
    return [{ typeId: type.id, name: type.name, entitled, taken, pending, remaining: entitled - taken, sample: type.balance === "fixed" ? types.sample : entitlements.sample }];
  });
}

export const typeName = (store: MockStore, typeId: string) => store.settings.leave.types.value.find((type) => type.id === typeId)?.name ?? typeId;

export const toLeaveItem = (store: MockStore, request: MockLeave): LeaveItem => ({
  ...toItem(store, request),
  leaveType: typeName(store, request.info.typeId),
  workingDays: daysUsed(store, request),
  resumption: returnOf(store, request),
});

/** Approvers above the requester may confirm a return or recall somebody. */
export const isOverseer = (store: MockStore, request: MockRequest, { person, can }: Session) =>
  request.requesterId !== person.id && can("leave.approve", { orgPath: orgPath(store, request.org_node_id) });

export function actionsFor(store: MockStore, request: MockLeave, session: Session, today = todayInLagos()): LeaveAction[] {
  const isOwn = request.requesterId === session.person.id;
  const overseer = isOverseer(store, request, session);
  const status = statusOf(request, today);
  const actions: LeaveAction[] = [];
  if (isOwn && status === "returned" && session.can("leave.edit")) actions.push("edit");
  if (isOwn && ["awaiting_approval", "returned", "approved"].includes(status)) actions.push("cancel");
  if ((isOwn || overseer) && status === "awaiting_resumption") actions.push("resume");
  if (overseer && status === "on_leave" && today < lastDayOf(request.info)) actions.push("recall");
  if (request.status === "approved") actions.push("letter");
  return actions;
}
