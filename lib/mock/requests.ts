import type {
  Attachment, LeaveRecall, PersonChoice, ApprovalAction, ApprovalDetail, ApprovalItem, ApprovalModule, ApprovalStep, InboxTab, RequestStatus,
} from "@/lib/api/types";
import { type CalendarDate, eachDate, todayInLagos } from "@/lib/dates";
import type { Session } from "@/lib/mock/http";
import { actionsFor, balancesOf, daysUsed, isAway, lastDayOf, returnOf, statusOf, typeName } from "@/lib/mock/leave";
import { rolesOf } from "@/lib/mock/roles";
import { type RequisitionInfo, isRequisition, itemCategoryOf, toRequisitionInfo } from "@/lib/mock/requisitions";
import { previewRoute } from "@/lib/mock/approval-engine";
import { type MockStore, findNode, findPerson, nearest, orgPath, toRef } from "@/lib/mock/store";
import { type VoucherInfo, GUEST_HOUSE, isVoucher, toVoucherInfo, waitingTopUp } from "@/lib/mock/vouchers";
import { isWithin } from "@/lib/permissions";
import { countLeaveDays } from "@/modules/leave/working-days";

const HOUR = 3_600_000;

export type MockStep = {
  id: string;
  role: string;
  personId: string | null;
  state: ApprovalStep["state"];
  /** Differs from `personId` when a deputy signed. */
  actedById: string | null;
  actedAt: string | null;
  comment: string | null;
  reason: string | null;
  waitingSince: string | null;
  deadlineAt: string | null;
  deadlineHours: number;
};

export type LeaveInfo = {
  kind: "leave";
  typeId: string;
  start: CalendarDate;
  end: CalendarDate;
  reason: string | null;
  reliefOfficerId: string | null;
  contact: string | null;
  attachments: Attachment[];
  recall: LeaveRecall | null;
  returnedOn: CalendarDate | null;
  returnConfirmedById: string | null;
};
export type MockRequest = {
  id: string;
  module: ApprovalModule;
  org_node_id: string;
  requesterId: string;
  submittedAt: string;
  status: RequestStatus;
  amount: number | null;
  steps: MockStep[];
  /** Steps from before the request was returned and sent again. */
  earlierSteps: MockStep[];
  /** For the QR code on printed documents. Says nothing about the record. */
  verifyToken: string;
  info: LeaveInfo | RequisitionInfo | VoucherInfo;
};

export const MODULE_NAMES: Record<ApprovalModule, string> = { leave: "Leave request", requisition: "Requisition", voucher: "Guest voucher" };

// ---- Creating a request

export function countDays(store: MockStore, orgNodeId: string, start: CalendarDate, end: CalendarDate) {
  const { workingWeek, publicHolidays } = store.settings.calendar;
  const unitId = nearest(store, orgNodeId, ["unit", "office"])?.id ?? "default";
  return countLeaveDays(start, end, {
    workingWeek: workingWeek.value[unitId] ?? workingWeek.value.default,
    holidays: publicHolidays.value.map((holiday) => holiday.date),
  });
}

function makeCurrent(step: MockStep, at: string) {
  step.state = "current";
  step.waitingSince = at;
  step.deadlineAt = new Date(Date.parse(at) + step.deadlineHours * HOUR).toISOString();
}

/** The guest house confirms the rooms before anyone signs. Null when nobody works there. */
function roomStep(store: MockStore, prefix: string): MockStep | null {
  const path = orgPath(store, GUEST_HOUSE);
  const person = store.people.find((candidate) => candidate.status === "active" && rolesOf(store, candidate).some(({ role, orgNodeId }) => role.permissions.includes("voucher.charge") && orgNodeId !== null && isWithin(path, orgPath(store, orgNodeId))));
  return person
    ? { id: `${prefix}-rooms`, role: "Guest house", personId: person.id, state: "waiting", actedById: null, actedAt: null, comment: null, reason: null, waitingSince: null, deadlineAt: null, deadlineHours: 48 }
    : null;
}

/** The steps a request goes through, with the first one waiting from `at`. Null when nobody can approve it. */
function buildSteps(store: MockStore, input: Pick<MockRequest, "org_node_id" | "requesterId" | "amount" | "info">, prefix: string, at: string, needsRoomCheck = input.info.kind === "voucher"): MockStep[] | null {
  const { info } = input;
  const route = previewRoute(store, {
    module: info.kind,
    orgNodeId: input.org_node_id,
    requesterId: input.requesterId,
    amount: input.amount ?? undefined,
    ...(info.kind === "leave" ? { requestType: info.typeId, days: countDays(store, input.org_node_id, info.start, info.end).workingDays } : {}),
    ...(info.kind === "requisition" ? { requestType: info.typeId, itemCategory: itemCategoryOf(store, info) } : {}),
  });
  if (!route?.canSubmit) return null;
  const steps = route.steps.map<MockStep>((step) => ({
    id: `${prefix}-${step.sequence}`,
    role: step.label,
    personId: step.person?.id ?? null,
    state: step.state === "skipped" ? "skipped" : "waiting",
    actedById: null, actedAt: null, comment: null, reason: step.reason, waitingSince: null, deadlineAt: null,
    deadlineHours: step.deadlineHours,
  }));
  if (needsRoomCheck) {
    const rooms = roomStep(store, prefix);
    if (!rooms) return null;
    steps.unshift(rooms);
  }
  makeCurrent(steps.find((step) => step.state === "waiting")!, at);
  return steps;
}

const isActed = (step: MockStep) => step.actedAt !== null;
/** A voucher waits for its rooms first, unless they are already confirmed. */
const firstStatus = (kind: ApprovalModule, needsRoomCheck = true): RequestStatus => (kind !== "voucher" ? "awaiting_approval" : needsRoomCheck ? "awaiting_room_check" : "awaiting_signatures");

/** Sends a returned request again. It goes through every step from the start. */
export function sendAgain(store: MockStore, request: MockRequest, { info, amount = request.amount }: { info: MockRequest["info"]; amount?: number | null }, at: string, needsRoomCheck?: boolean) {
  const steps = buildSteps(store, { ...request, info, amount }, `${request.id}-${crypto.randomUUID()}`, at, needsRoomCheck);
  if (!steps) throw new Error(`Request ${request.id} has no approval route.`);
  request.earlierSteps.push(...request.steps.filter(isActed));
  Object.assign(request, { info, amount, steps, submittedAt: at, status: firstStatus(info.kind, needsRoomCheck) });
}

/** Asks only the guest house again, after a change to the rooms that needs no new signature. */
export function checkRoomsAgain(store: MockStore, request: MockRequest, at: string) {
  const rooms = roomStep(store, `${request.id}-${crypto.randomUUID()}`);
  if (!rooms) throw new Error("Nobody at the guest house can confirm rooms.");
  makeCurrent(rooms, at);
  const isRooms = ({ id }: MockStep) => id.endsWith("-rooms");
  request.earlierSteps.push(...request.steps.filter((step) => isRooms(step) && isActed(step)));
  Object.assign(request, { steps: [rooms, ...request.steps.filter((step) => !isRooms(step))], status: "awaiting_room_check" });
}

/** Sends a higher total to the signatories while the stay goes on. */
export function askForMore(store: MockStore, request: MockRequest, amount: number, at: string) {
  const steps = buildSteps(store, { ...request, amount }, `${request.id}-${crypto.randomUUID()}`, at, false);
  if (!steps) throw new Error(`Request ${request.id} has no approval route.`);
  request.earlierSteps.push(...request.steps.filter(isActed));
  request.steps = steps;
}

/** Steps nobody reached are shown as skipped. */
export function skipRest(request: MockRequest, reason: string) {
  for (const step of request.steps) {
    if (step.state === "current" || step.state === "waiting") Object.assign(step, { state: "skipped", reason, waitingSince: null, deadlineAt: null });
  }
}

/** Ends a request at its requester's wish. */
export function cancelRequest(request: MockRequest) {
  request.status = "cancelled";
  skipRest(request, "Skipped: the request was cancelled");
}

export function startRequest(store: MockStore, input: Pick<MockRequest, "id" | "org_node_id" | "requesterId" | "submittedAt" | "amount" | "info">): MockRequest {
  const steps = buildSteps(store, input, input.id, input.submittedAt);
  if (!steps) throw new Error(`Request ${input.id} has no approval route.`);
  const { kind } = input.info;
  return { ...input, module: kind, status: firstStatus(kind), steps, earlierSteps: [], verifyToken: crypto.randomUUID() };
}

// ---- Who holds a request, and deciding it

export const currentStep = (request: MockRequest) => request.steps.find((step) => step.state === "current") ?? null;

export function activeDelegation(store: MockStore, personId: string, module?: ApprovalModule, today = todayInLagos()) {
  return store.delegations.find(
    (item) => item.personId === personId && item.startDate <= today && today <= item.endDate && (!module || item.modules.includes(module)),
  );
}

/** The person who can act on a step now: the approver, or their deputy while a delegation is active. */
export function holderOf(store: MockStore, request: MockRequest, step: MockStep): string | null {
  if (step.personId === null) return null;
  const deputyId = activeDelegation(store, step.personId, request.module)?.deputyId;
  // Nobody approves their own request, so one raised by the deputy stays with the approver.
  if (!deputyId || deputyId === request.requesterId || findPerson(store, deputyId)?.status !== "active") return step.personId;
  return deputyId;
}

const ENDINGS = { approve: "done", return: "returned", decline: "declined" } as const;

/** Records a decision on the current step and moves the request on. Checks nothing. */
export function decide(store: MockStore, request: MockRequest, { action, actorId, comment, at }: { action: ApprovalAction; actorId: string; comment: string | null; at: string }) {
  const step = currentStep(request)!;
  Object.assign(step, { state: ENDINGS[action], actedById: actorId, actedAt: at, comment });
  const topUp = isVoucher(request) ? waitingTopUp(request.info) : null;
  if (topUp && action !== "approve") {
    // Only the extra money is refused. The voucher stays as it was approved.
    topUp.state = ENDINGS[action] as "returned" | "declined";
    return skipRest(request, "Skipped: the top-up was refused");
  }
  if (action !== "approve") {
    request.status = action === "return" ? "returned" : "declined";
    return;
  }
  const next = request.steps.find((candidate) => candidate.state === "waiting");
  if (next) {
    if (request.status === "awaiting_room_check") request.status = "awaiting_signatures";
    return makeCurrent(next, at);
  }
  if (topUp) {
    topUp.state = "approved";
    request.amount = (request.amount ?? 0) + topUp.amount;
  }
  request.status = "approved";
}

// ---- The inbox

const timeOf = (step: MockStep) => step.actedAt ?? step.waitingSince ?? "";

/** The step that puts a request on one of a person's tabs, or null. */
export function inboxStep(store: MockStore, request: MockRequest, personId: string, tab: InboxTab): MockStep | null {
  const matches = request.steps.filter((step) => {
    const isCurrent = step.state === "current";
    if (tab === "waiting") return isCurrent && holderOf(store, request, step) === personId;
    if (tab === "done") return step.actedById === personId;
    return step.personId === personId && (isCurrent ? holderOf(store, request, step) !== personId : step.actedById !== null && step.actedById !== personId);
  });
  return matches.at(-1) ?? null;
}

export function inboxFor(store: MockStore, personId: string, tab: InboxTab) {
  return store.requests
    .flatMap((request) => {
      const step = inboxStep(store, request, personId, tab);
      return step ? [{ request, isOpen: step.state === "current", at: timeOf(step) }] : [];
    })
    .sort((a, b) =>
      // Waiting work comes first, oldest first. Finished work is newest first.
      a.isOpen !== b.isOpen ? (a.isOpen ? -1 : 1) : a.isOpen ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at),
    );
}

export const isInvolved = (store: MockStore, request: MockRequest, personId: string) =>
  request.requesterId === personId ||
  request.steps.some((step) => step.personId === personId || step.actedById === personId || (step.state === "current" && holderOf(store, request, step) === personId));

// ---- What the API returns

function toStep(store: MockStore, request: MockRequest, step: MockStep): ApprovalStep {
  const actingId = step.actedById ?? (step.state === "current" ? holderOf(store, request, step) : step.personId);
  const isDeputy = actingId !== step.personId;
  return {
    id: step.id,
    role: step.role,
    person: step.state === "skipped" && actingId === request.requesterId ? null : toRef(store, actingId),
    state: step.state,
    actedAt: step.actedAt,
    comment: step.comment,
    reason: step.reason,
    signedFor: isDeputy ? (toRef(store, step.personId)?.name ?? null) : null,
    waitingSince: step.waitingSince,
    deadlineAt: step.deadlineAt,
  };
}

export function toItem(store: MockStore, request: MockRequest): ApprovalItem {
  const { info } = request;
  const requester = toRef(store, request.requesterId)!;
  const submitted: ApprovalStep = {
    id: `${request.id}-0`, role: "Submitted", person: requester, state: "done", actedAt: request.submittedAt,
    comment: null, reason: null, signedFor: null, waitingSince: null, deadlineAt: null,
  };
  return {
    id: request.id,
    module: request.module,
    org_node_id: request.org_node_id,
    unit: nearest(store, request.org_node_id, ["unit", "office", "school", "university"]),
    requester,
    submittedAt: request.submittedAt,
    status: statusOf(request),
    amount: request.amount,
    dates: info.kind === "requisition" ? null : { start: info.start, end: info.end },
    steps: [submitted, ...request.steps.map((step) => toStep(store, request, step))],
  };
}

/** Approved leave in one department, without its type. */
export function awayIn(store: MockStore, request: Pick<MockRequest, "org_node_id" | "requesterId">, start: CalendarDate, end: CalendarDate) {
  return store.requests.flatMap((other) => {
    if (!isAway(other) || other.org_node_id !== request.org_node_id || other.requesterId === request.requesterId) return [];
    const away = { personId: other.requesterId, start: other.info.start, end: lastDayOf(other.info) };
    return away.start <= end && away.end >= start ? [away] : [];
  });
}

/** Working days on which one more absence would leave the department short of people. */
export function shortDatesFor(store: MockStore, orgNodeId: string, start: CalendarDate, end: CalendarDate, away: { start: CalendarDate; end: CalendarDate }[]) {
  const headcount = store.people.filter((person) => person.org_node_id === orgNodeId && person.status === "active").length;
  const { value: minimums } = store.settings.leave.minimumStaffing;
  const minimum = minimums[orgNodeId] ?? minimums.default;
  const shortDates = eachDate(start, end).filter((date) => {
    if (countDays(store, orgNodeId, date, date).workingDays === 0) return false;
    const others = away.filter((person) => person.start <= date && date <= person.end).length;
    return others > 0 && headcount - others - 1 < minimum;
  });
  return { minimum, shortDates };
}

function reliefChoice(store: MockStore, personId: string | null): PersonChoice | null {
  const person = personId ? findPerson(store, personId) : undefined;
  return person ? { id: person.id, name: person.name, staffNo: person.staffNo, jobTitle: person.jobTitle, unit: findNode(store, person.org_node_id)?.name ?? "" } : null;
}

function toInfo(store: MockStore, request: MockRequest, session: Session): ApprovalDetail["info"] {
  const { info } = request;
  if (isVoucher(request)) return toVoucherInfo(store, request, session);
  if (info.kind === "voucher") throw new Error("Unreachable");
  if (isRequisition(request)) return toRequisitionInfo(store, request, session);
  if (info.kind === "requisition") throw new Error("Unreachable");
  const { start, end } = info;
  const leave = { ...request, info };
  const days = countDays(store, request.org_node_id, start, end);
  const balance = balancesOf(store, request.requesterId).find((item) => item.typeId === info.typeId);
  // Once approved, the days are already taken off.
  const counted = request.status === "approved" ? daysUsed(store, leave) : 0;
  const before = (balance?.remaining ?? 0) + counted;
  const away = awayIn(store, request, start, end);
  const seesFiles = request.requesterId === session.person.id || session.can("staff.sensitive.view", { orgPath: orgPath(store, request.org_node_id) });
  return {
    kind: "leave",
    typeId: info.typeId,
    leaveType: typeName(store, info.typeId),
    days,
    balance: balance ? { before, after: before - (counted || days.workingDays) } : null,
    reason: info.reason,
    reliefOfficer: toRef(store, info.reliefOfficerId)?.name ?? null,
    reliefOfficerChoice: request.requesterId === session.person.id ? reliefChoice(store, info.reliefOfficerId) : null,
    contact: info.contact,
    attachments: seesFiles || info.attachments.length === 0 ? info.attachments : null,
    resumption: returnOf(store, leave),
    recall: info.recall,
    actions: actionsFor(store, leave, session),
    verifyToken: request.status === "approved" ? request.verifyToken : null,
    clashes: away.map(({ personId, ...dates }) => ({ name: toRef(store, personId)!.name, ...dates })),
    staffing: shortDatesFor(store, request.org_node_id, start, end, away),
  };
}

const ACTIONS: Partial<Record<ApprovalStep["state"], ApprovalAction>> = { done: "approve", returned: "return", declined: "decline" };

export function toDetail(store: MockStore, request: MockRequest, session: Session): ApprovalDetail {
  const viewerId = session.person.id;
  const holdsNow = inboxStep(store, request, viewerId, "waiting") !== null;
  const mine = holdsNow ? undefined : request.steps.filter((step) => step.actedById && (step.actedById === viewerId || step.personId === viewerId)).at(-1);
  const action = mine && ACTIONS[mine.state];
  return {
    ...toItem(store, request),
    info: toInfo(store, request, session),
    earlierSteps: request.earlierSteps.map((step) => toStep(store, request, step)),
    outcome: mine && action ? { action, person: toRef(store, mine.actedById)!, at: mine.actedAt! } : null,
  };
}
