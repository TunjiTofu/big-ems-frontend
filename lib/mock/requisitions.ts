import type { Attachment, BudgetChoice, CashAdvance, Receipt, RequestStatus, RequisitionAction, RequisitionDecisionInfo, RequisitionFormInfo, RequisitionItem, RequisitionTypeId, SpendingLimit } from "@/lib/api/types";
import { type CalendarDate, daysBetween, todayInLagos } from "@/lib/dates";
import { isWithin } from "@/lib/permissions";
import type { Session } from "@/lib/mock/http";
import { type MockRequest, toItem } from "@/lib/mock/requests";
import type { MockSpendingLimit } from "@/lib/mock/seed/requests";
import type { MockPerson } from "@/lib/mock/seed/people";
import { type MockStore, findNode, nearest, orgPath, toRef } from "@/lib/mock/store";
import { REQUISITION_TYPES, categoryOf, spentOf } from "@/modules/requisitions/rules";

type Act = { byId: string; at: string };
export type MockAdvance = {
  retireBy: CalendarDate;
  released: (Act & { on: CalendarDate; reference: string | null }) | null;
  retirement: { receipts: Receipt[]; note: string | null; attachments: Attachment[]; submittedAt: string } | null;
  returned: (Act & { comment: string }) | null;
  accepted: Act | null;
};
export type RequisitionInfo = {
  kind: "requisition";
  typeId: RequisitionTypeId;
  budgetLine: string;
  purpose: string;
  neededBy: CalendarDate;
  lines: { id: string; itemId: string | null; description: string; quantity: number; unitOfMeasure: string; unitCost: number }[];
  attachments: Attachment[];
  started: Act | null;
  supplies: (Act & { id: string; date: CalendarDate; note: string | null; lines: { lineId: string; quantity: number }[] })[];
  advance: MockAdvance | null;
};
export type MockRequisition = MockRequest & { info: RequisitionInfo };
export const isRequisition = (request: MockRequest): request is MockRequisition => request.info.kind === "requisition";
export const requisitions = (store: MockStore): MockRequisition[] => store.requests.filter(isRequisition);

/** Rounded, so that 0.1 + 0.2 of something still adds up. */
export const suppliedOf = ({ supplies }: RequisitionInfo, lineId: string) =>
  Math.round(supplies.reduce((sum, supply) => sum + (supply.lines.find((line) => line.lineId === lineId)?.quantity ?? 0), 0) * 1000) / 1000;

/** Moves an approved requisition on: what was supplied, or where the cash advance stands. */
export function requisitionStatus({ status, info }: MockRequisition, today = todayInLagos()): RequestStatus {
  if (status !== "approved") return status;
  const { advance } = info;
  if (advance) {
    if (!advance.released) return "approved";
    if (advance.accepted) return "retired";
    if (advance.retirement && !advance.returned) return "retirement_submitted";
    return advance.retireBy < today ? "overdue" : "released";
  }
  if (info.lines.every((line) => suppliedOf(info, line.id) >= line.quantity)) return "fulfilled";
  if (info.supplies.length > 0) return "partly_fulfilled";
  return info.started ? "being_fulfilled" : "approved";
}

export const overdueAdvanceOf = (store: MockStore, personId: string, exceptId?: string) =>
  requisitions(store).find((request) => request.requesterId === personId && request.id !== exceptId && requisitionStatus(request) === "overdue");

// ---- Spending limits

const isUnder = (store: MockStore, limit: MockSpendingLimit, request: MockRequisition) =>
  request.info.budgetLine === limit.budgetLine && isWithin(orgPath(store, request.org_node_id), orgPath(store, limit.org_node_id));

/** What a request takes from its limit: the amount approved, and for a retired advance what was really spent. */
const costTo = ({ amount, info }: MockRequisition) => (info.advance?.accepted ? spentOf(info.advance.retirement!.receipts) : (amount ?? 0));

/** Worked out from the requests, so an approved one is counted at once and a cancelled one gives its money back. */
export function limitFigures(store: MockStore, limit: MockSpendingLimit, exceptId?: string) {
  const under = requisitions(store).filter((request) => request.id !== exceptId && isUnder(store, limit, request));
  const used = limit.spentBefore + under.filter((request) => request.status === "approved").reduce((sum, request) => sum + costTo(request), 0);
  const pending = under.filter((request) => request.status === "awaiting_approval" || request.status === "returned").reduce((sum, request) => sum + (request.amount ?? 0), 0);
  return { used, pending, remaining: limit.amount - used };
}

export const findLimit = (store: MockStore, orgNodeId: string, budgetLine: string) =>
  store.spendingLimits.find((limit) => limit.budgetLine === budgetLine && isWithin(orgPath(store, orgNodeId), orgPath(store, limit.org_node_id)));

export const toLimit = (store: MockStore, limit: MockSpendingLimit): SpendingLimit => ({
  id: limit.id,
  unit: { id: limit.org_node_id, name: findNode(store, limit.org_node_id)!.name },
  budgetLine: limit.budgetLine,
  amount: limit.amount,
  ...limitFigures(store, limit),
  sample: limit.sample,
  history: [...limit.history].reverse().map(({ byId, ...change }) => ({ ...change, by: toRef(store, byId)!.name })),
});

export const RAW_MATERIALS = "Raw materials";
const lineCategory = (budgetLine: string) => (budgetLine === RAW_MATERIALS ? "raw_materials" : null);
export const itemCategoryOf = (store: MockStore, { lines, budgetLine }: Pick<RequisitionInfo, "lines" | "budgetLine">) =>
  categoryOf(lines.map((line) => line.itemId), budgetLine, store.catalogue, [{ budgetLine, category: lineCategory(budgetLine) }]);

export function formInfoFor(store: MockStore, person: MockPerson, exceptId?: string): RequisitionFormInfo {
  const path = orgPath(store, person.org_node_id);
  const overdue = overdueAdvanceOf(store, person.id, exceptId);
  return {
    unit: nearest(store, person.org_node_id, ["unit", "office"])!,
    place: findNode(store, person.org_node_id)!.name,
    catalogue: store.catalogue,
    budgets: store.spendingLimits
      .filter((limit) => isWithin(path, orgPath(store, limit.org_node_id)))
      .map<BudgetChoice>((limit) => {
        const { remaining, pending } = limitFigures(store, limit, exceptId);
        return { budgetLine: limit.budgetLine, category: lineCategory(limit.budgetLine), amount: limit.amount, remaining, pending, sample: limit.sample };
      })
      .sort((a, b) => a.budgetLine.localeCompare(b.budgetLine)),
    overdueAdvance: overdue ? { id: overdue.id, retireBy: overdue.info.advance!.retireBy } : null,
  };
}

// ---- What the API returns

const act = (store: MockStore, item: Act | null) => item && { by: toRef(store, item.byId)!.name, at: item.at };

function toAdvance(store: MockStore, request: MockRequisition, today = todayInLagos()): CashAdvance | null {
  const { advance } = request.info;
  if (!advance) return null;
  const { retireBy, released, retirement, returned, accepted } = advance;
  return {
    retireBy,
    released: released && { on: released.on, by: toRef(store, released.byId)!.name, reference: released.reference },
    retirement,
    returned: returned && { by: toRef(store, returned.byId)!.name, at: returned.at, comment: returned.comment },
    accepted: act(store, accepted),
    daysOverdue: requisitionStatus(request, today) === "overdue" ? daysBetween(retireBy, today) : 0,
  };
}

export function requisitionActions(store: MockStore, request: MockRequisition, { person, can }: Session): RequisitionAction[] {
  const isOwn = request.requesterId === person.id;
  const scope = { orgPath: orgPath(store, request.org_node_id) };
  const status = requisitionStatus(request);
  const { advance } = request.info;
  const actions: RequisitionAction[] = [];
  if (isOwn) {
    if (status === "returned" && can("requisition.edit")) actions.push("edit");
    if (["awaiting_approval", "returned", "approved"].includes(status)) actions.push("cancel");
    if (status === "released" || status === "overdue") actions.push("retire");
    // Nobody supplies, pays out or checks their own request.
    return actions;
  }
  if (advance) {
    if (!can("requisition.advances.manage", scope)) return actions;
    if (status === "approved") actions.push("release");
    if (status === "retirement_submitted") actions.push("review");
    return actions;
  }
  if (!can("requisition.fulfil", scope)) return actions;
  if (status === "approved") actions.push("start");
  if (["approved", "being_fulfilled", "partly_fulfilled"].includes(status)) actions.push("fulfil");
  return actions;
}

export function toRequisitionInfo(store: MockStore, request: MockRequisition, session: Session): RequisitionDecisionInfo {
  const { info } = request;
  const limit = findLimit(store, request.org_node_id, info.budgetLine);
  return {
    kind: "requisition",
    typeId: info.typeId,
    requisitionType: REQUISITION_TYPES[info.typeId].name,
    purpose: info.purpose,
    neededBy: info.neededBy,
    budgetLine: info.budgetLine,
    lines: info.lines.map((line) => ({ ...line, supplied: suppliedOf(info, line.id) })),
    attachments: info.attachments,
    limit: limit ? { budgetLine: info.budgetLine, remaining: limitFigures(store, limit).remaining, isReserved: request.status === "approved" } : null,
    supplies: info.supplies.map(({ byId, ...supply }) => ({ ...supply, by: toRef(store, byId)!.name })),
    started: act(store, info.started),
    advance: toAdvance(store, request),
    actions: requisitionActions(store, request, session),
  };
}

export const toRequisitionItem = (store: MockStore, request: MockRequisition): RequisitionItem => ({
  ...toItem(store, request),
  typeId: request.info.typeId,
  requisitionType: REQUISITION_TYPES[request.info.typeId].name,
  budgetLine: request.info.budgetLine,
  purpose: request.info.purpose,
  neededBy: request.info.neededBy,
  advance: toAdvance(store, request),
});
