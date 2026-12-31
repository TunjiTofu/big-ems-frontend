import { z } from "zod";
import type { AdvanceList, AdvanceTab, ApprovalTime, OpenRequisition, OrgRef, RequestStatus, RequisitionDraft, RequisitionSpend, RequisitionTypeId, SpendingLimits } from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import { type CalendarDate, isCalendarDate, todayInLagos } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/format";
import { type Permission, isWithin } from "@/lib/permissions";
import { previewRoute } from "@/lib/mock/approval-engine";
import { type Context, type MockRoute, type Result, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { peopleWho, readRequest } from "@/lib/mock/inbox-handlers";
import { notify } from "@/lib/mock/notify";
import { type MockRequest, cancelRequest, currentStep, holderOf, sendAgain, startRequest, toDetail } from "@/lib/mock/requests";
import { type MockRequisition, type RequisitionInfo, formInfoFor, isRequisition, limitFigures, requisitionActions, requisitionStatus, requisitions, suppliedOf, toLimit, toRequisitionItem } from "@/lib/mock/requisitions";
import { type MockStore, findNode, nearest, orgPath } from "@/lib/mock/store";
import { REQUISITION_TYPES, TYPE_IDS, checkRequisition, checkRetirement } from "@/modules/requisitions/rules";

const HOUR = 3_600_000;
const calendarDate = (message: string) => text(message).refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.");
const maybeDate = z.string().refine(isCalendarDate).nullable().catch(null);
const kobo = z.int().nullable().catch(null);
const files = z.array(z.object({ id: z.string(), name: z.string() })).max(10).default([]);
const asErrors = (errors: Record<string, string>) => Object.fromEntries(Object.entries(errors).map(([name, message]) => [name, [message]]));
const readType = (query: URLSearchParams) => TYPE_IDS.find((id) => id === query.get("type"));

function placeFilter(store: MockStore, query: URLSearchParams) {
  const nodeId = query.get("orgNodeId");
  const within = nodeId ? findNode(store, nodeId)?.path : undefined;
  if (nodeId && !within) throw invalid({ orgNodeId: ["Choose a unit."] });
  return (orgNodeId: string) => !within || isWithin(orgPath(store, orgNodeId), within);
}
/** Requisitions a person may look into with a permission, limited to `?orgNodeId=`. */
function visible({ store, session, query }: Context, permission: Permission = "requisition.view") {
  const isInPlace = placeFilter(store, query);
  return requisitions(store).filter((request) => session.can(permission, { orgPath: orgPath(store, request.org_node_id) }) && isInPlace(request.org_node_id));
}
const newestFirst = (a: MockRequest, b: MockRequest) => b.submittedAt.localeCompare(a.submittedAt);

// ---- The form

const getFormInfo = ({ store, session, query }: Context): Result => {
  if (!session.can("requisition.create")) throw forbidden();
  return { body: { data: formInfoFor(store, session.person, query.get("requestId") ?? undefined) } };
};

const draftKey = (personId: string, typeId: RequisitionTypeId) => `${personId}/requisition-${typeId}`;
const listDrafts = ({ store, session }: Context): Result => {
  if (!session.can("requisition.create")) throw forbidden();
  const drafts = TYPE_IDS.flatMap<RequisitionDraft>((typeId) => {
    const draft = store.drafts.get(draftKey(session.person.id, typeId));
    return draft ? [{ typeId, savedAt: draft.savedAt }] : [];
  });
  return { body: { data: drafts } };
};

const inputSchema = z.object({
  typeId: z.enum(["store", "purchase", "advance", "service"], { error: "Choose a type of requisition." }),
  budgetLine: z.string().default(""),
  neededBy: maybeDate,
  purpose: z.string().trim().default(""),
  lines: z.array(z.object({
    id: z.string().min(1), itemId: z.string().nullable().default(null), description: z.string().trim().default(""),
    quantity: z.number().nullable().catch(null), unitOfMeasure: z.string().trim().default(""), unitCost: kobo,
  })).max(100, "Use 100 lines or fewer.").default([]),
  amount: kobo,
  retireBy: maybeDate,
  attachments: files,
});

/** Checks a requisition with the same rules as the form, then that somebody can approve it. */
function readInput({ store, session: { person }, body }: Context, except?: MockRequisition): { info: RequisitionInfo; amount: number } {
  const input = parse(inputSchema, body);
  if (except && input.typeId !== except.info.typeId) throw invalid({ form: ["The type of a requisition cannot change. Cancel this one and start another."] });
  const lines = input.typeId === "advance" ? [] : input.lines;
  const { errors, total, category } = checkRequisition({ ...input, lines: lines.map(({ description, ...line }) => ({ ...line, item: description })) }, formInfoFor(store, person, except?.id), todayInLagos());
  if (Object.keys(errors).length > 0) throw invalid(asErrors(errors));
  const route = previewRoute(store, { module: "requisition", orgNodeId: person.org_node_id, requesterId: person.id, requestType: input.typeId, itemCategory: category, amount: total });
  if (!route?.canSubmit) throw invalid({ form: [route?.problem ?? "No approval rule covers this request. Ask BIG ICT to add one."] });
  return {
    amount: total,
    info: {
      kind: "requisition", typeId: input.typeId, budgetLine: input.budgetLine, purpose: input.purpose, neededBy: input.neededBy!,
      lines: lines as RequisitionInfo["lines"], attachments: input.attachments, started: null, supplies: [],
      advance: input.typeId === "advance" ? { retireBy: input.retireBy!, released: null, retirement: null, returned: null, accepted: null } : null,
    },
  };
}

const tellApprover = (store: MockStore, request: MockRequisition) =>
  notify(store, holderOf(store, request, currentStep(request)!)!, "approval_waiting", `Requisition ${request.id} needs your approval`, `/approvals?item=${request.id}`);

const addRequisition = (context: Context): Result => {
  const { store, session } = context;
  if (!session.can("requisition.create")) throw forbidden();
  const input = readInput(context);
  const highest = Math.max(0, ...requisitions(store).map((request) => Number(request.id.slice(3))));
  const request = startRequest(store, {
    id: `RQ-${String(highest + 1).padStart(4, "0")}`, org_node_id: session.person.org_node_id, requesterId: session.person.id, submittedAt: new Date().toISOString(), ...input,
  }) as MockRequisition;
  store.requests.push(request);
  store.drafts.delete(draftKey(session.person.id, input.info.typeId));
  tellApprover(store, request);
  return { status: 201, body: { data: toDetail(store, request, session) } };
};

// ---- What happens to one requisition

function readFor(context: Context, action: ReturnType<typeof requisitionActions>[number]): MockRequisition {
  const request = readRequest(context);
  if (!isRequisition(request)) throw notFound();
  if (!requisitionActions(context.store, request, context.session).includes(action)) throw forbidden();
  return request;
}
const answer = ({ store, session }: Context, request: MockRequisition): Result => ({ body: { data: toDetail(store, request, session) } });
const act = ({ session }: Context) => ({ byId: session.person.id, at: new Date().toISOString() });
const tellRequester = (store: MockStore, request: MockRequisition, title: string) => notify(store, request.requesterId, "requisition_update", title, `/requisitions/${request.id}`);
/** The day the last approver signed. Nothing is supplied or paid out before it. */
const approvedOn = (request: MockRequisition): CalendarDate => todayInLagos(new Date(request.steps.map((step) => step.actedAt ?? "").sort().at(-1) || request.submittedAt));
const happened = (message: string, min: CalendarDate) =>
  calendarDate(message).superRefine((date, check) => {
    const problem = isCalendarDate(date) ? dateProblem(date, { min, max: todayInLagos() }) : null;
    if (problem) check.addIssue({ code: "custom", message: problem });
  });
const note = z.string().trim().max(500, "Shorten the note to 500 characters or fewer.").default("");

const resend = (context: Context): Result => {
  const { store, session } = context;
  const request = readFor(context, "edit");
  sendAgain(store, request, readInput(context, request), new Date().toISOString());
  store.drafts.delete(`${session.person.id}/requisition-${request.id}`);
  tellApprover(store, request);
  return answer(context, request);
};

const cancel = (context: Context): Result => {
  const { store } = context;
  const request = readFor(context, "cancel");
  const step = currentStep(request);
  const told = new Set([...request.steps.flatMap((item) => item.actedById ?? []), ...(step ? [holderOf(store, request, step)!] : [])]);
  cancelRequest(request);
  for (const personId of told) notify(store, personId, "requisition_update", `Requisition ${request.id} was cancelled`, `/requisitions/${request.id}`);
  return answer(context, request);
};

const start = (context: Context): Result => {
  const request = readFor(context, "start");
  request.info.started = act(context);
  tellRequester(context.store, request, `Someone is working on requisition ${request.id}`);
  return answer(context, request);
};

const supply = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "fulfil");
  const { info } = request;
  const input = parse(z.object({
    date: happened("Enter the date the items were supplied.", approvedOn(request)),
    note,
    lines: z.array(z.object({ lineId: z.string(), quantity: z.number({ error: "Enter a quantity." }).nonnegative("Enter zero or more.") })),
  }), body);
  const errors: Record<string, string> = {};
  input.lines.forEach(({ lineId, quantity }, index) => {
    const line = info.lines.find((item) => item.id === lineId);
    const balance = line ? Math.round((line.quantity - suppliedOf(info, line.id)) * 1000) / 1000 : 0;
    if (quantity > balance) errors[`lines.${index}.quantity`] = `Only ${formatNumber(balance)} left to supply.`;
  });
  const lines = input.lines.filter((line) => line.quantity > 0);
  if (lines.length === 0) errors.form = "Enter a quantity for at least one line.";
  if (new Set(lines.map((line) => line.lineId)).size !== lines.length) errors.form = "A line is listed twice.";
  if (Object.keys(errors).length > 0) throw invalid(asErrors(errors));
  info.supplies.push({ id: `${request.id}-S${info.supplies.length + 1}`, date: input.date, note: input.note || null, lines, ...act(context) });
  tellRequester(store, request, requisitionStatus(request) === "fulfilled" ? `Everything on requisition ${request.id} has been supplied` : `Part of requisition ${request.id} has been supplied`);
  return answer(context, request);
};

const release = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "release");
  const { on, reference } = parse(z.object({ on: happened("Enter the date the money was released.", approvedOn(request)), reference: z.string().trim().max(100, "Shorten the reference to 100 characters or fewer.").default("") }), body);
  request.info.advance!.released = { on, reference: reference || null, ...act(context) };
  tellRequester(store, request, `Your cash advance ${request.id} was released`);
  return answer(context, request);
};

const retirementSchema = z.object({
  receipts: z.array(z.object({ id: z.string().min(1), date: maybeDate, description: z.string().trim().default(""), amount: kobo })).max(100, "Use 100 receipts or fewer.").default([]),
  note: z.string().trim().default(""),
  attachments: files,
});
const retire = (context: Context): Result => {
  const { store, session, body } = context;
  const request = readFor(context, "retire");
  const advance = request.info.advance!;
  const input = parse(retirementSchema.extend({ nothingSpent: z.boolean().default(false) }), body);
  const errors = checkRetirement(input, advance.released!.on, todayInLagos());
  if (Object.keys(errors).length > 0) throw invalid(asErrors(errors));
  const { nothingSpent, receipts, attachments } = input;
  Object.assign(advance, {
    retirement: { receipts: nothingSpent ? [] : receipts, note: input.note || null, attachments: nothingSpent ? [] : attachments, submittedAt: new Date().toISOString() },
    returned: null,
  });
  store.drafts.delete(`${session.person.id}/retire-${request.id}`);
  for (const personId of peopleWho(store, "requisition.advances.manage")) {
    if (personId !== session.person.id) notify(store, personId, "requisition_update", `Cash advance ${request.id} was retired and needs checking`, `/requisitions/${request.id}`);
  }
  return answer(context, request);
};

const review = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "review");
  const { action, comment } = parse(z.object({ action: z.enum(["accept", "return"], { error: "Choose accept or return." }), comment: z.string().trim().max(1000, "Shorten the comment to 1,000 characters or fewer.").default("") }), body);
  if (action === "return" && !comment) throw invalid({ comment: ["Write a comment that says what needs to change."] });
  const advance = request.info.advance!;
  if (action === "accept") advance.accepted = act(context);
  else advance.returned = { ...act(context), comment };
  tellRequester(store, request, action === "accept" ? `Your receipts for cash advance ${request.id} were accepted` : `Your receipts for cash advance ${request.id} were returned to you`);
  return answer(context, request);
};

// ---- Lists and reports

const list = (context: Context): Result => {
  const { store, session, query } = context;
  const { person, can } = session;
  const scope = parse(z.enum(["mine", "unit", "all"], { error: "Choose a list." }), query.get("scope") ?? "mine");
  if (!can(scope === "mine" ? "requisition.create" : "requisition.view")) throw forbidden();
  const unit = nearest(store, person.org_node_id, ["unit", "office"]);
  const unitPath = unit ? orgPath(store, unit.id) : null;
  const status = query.get("status") as RequestStatus | null;
  const type = readType(query);
  const found = (scope === "mine" ? requisitions(store).filter((request) => request.requesterId === person.id) : visible(context))
    .filter((request) => (scope !== "unit" || (unitPath !== null && isWithin(orgPath(store, request.org_node_id), unitPath))) && (!status || requisitionStatus(request) === status) && (!type || request.info.typeId === type))
    .sort(newestFirst);
  const page = paginate(found, query);
  return { body: { ...page, data: page.data.map((request) => toRequisitionItem(store, request)) } };
};

const listAdvances = (context: Context): Result => {
  const { store, session, query } = context;
  if (!session.can("requisition.create") && !session.can("requisition.view")) throw forbidden();
  const isOwn = (request: MockRequisition) => request.requesterId === session.person.id;
  const isAdvance = (request: MockRequisition) => request.info.advance !== null;
  const seen = visible(context).filter(isAdvance);
  const managed = visible(context, "requisition.advances.manage").filter((request) => isAdvance(request) && !isOwn(request));
  const tabs: Record<AdvanceTab, MockRequisition[]> = {
    mine: requisitions(store).filter((request) => isAdvance(request) && isOwn(request)),
    release: managed.filter((request) => requisitionStatus(request) === "approved"),
    review: managed.filter((request) => requisitionStatus(request) === "retirement_submitted"),
    overdue: seen.filter((request) => requisitionStatus(request) === "overdue"),
    unretired: seen.filter((request) => ["released", "overdue", "retirement_submitted"].includes(requisitionStatus(request))),
    all: seen,
  };
  const tab = parse(z.enum(["mine", "release", "review", "overdue", "unretired", "all"], { error: "Choose a list." }), query.get("tab") ?? "mine");
  const byDue = (a: MockRequisition, b: MockRequisition) => a.info.advance!.retireBy.localeCompare(b.info.advance!.retireBy);
  const page = paginate([...tabs[tab]].sort(tab === "mine" || tab === "all" ? newestFirst : byDue), query);
  const counts = Object.fromEntries(Object.entries(tabs).map(([name, items]) => [name, items.length])) as Record<AdvanceTab, number>;
  return { body: { data: page.data.map((request) => toRequisitionItem(store, request)), meta: { ...page.meta, counts } } satisfies AdvanceList };
};

const requireView = ({ session }: Context) => {
  if (!session.can("requisition.view")) throw forbidden();
};
const unitOf = (store: MockStore, request: MockRequest): OrgRef => nearest(store, request.org_node_id, ["unit", "office"])!;

const NOT_FINISHED: RequestStatus[] = ["awaiting_approval", "returned", "approved", "being_fulfilled", "partly_fulfilled"];
const reportOpen = (context: Context): Result => {
  requireView(context);
  const rows = visible(context).filter((request) => NOT_FINISHED.includes(requisitionStatus(request))).sort((a, b) => newestFirst(b, a));
  const page = paginate(rows, context.query);
  return { body: { ...page, data: page.data.map<OpenRequisition>((request) => ({ ...toRequisitionItem(context.store, request), ageDays: Math.floor((Date.now() - Date.parse(request.submittedAt)) / (24 * HOUR)) })) } };
};

const reportApprovalTime = (context: Context): Result => {
  requireView(context);
  const units = new Map<string, { unit: OrgRef; hours: number[] }>();
  for (const request of visible(context)) {
    if (request.status !== "approved") continue;
    const unit = unitOf(context.store, request);
    const last = request.steps.map((step) => step.actedAt ?? "").sort().at(-1)!;
    const row = units.get(unit.id) ?? { unit, hours: [] };
    row.hours.push((Date.parse(last) - Date.parse(request.submittedAt)) / HOUR);
    units.set(unit.id, row);
  }
  const rows = [...units.values()]
    .map<ApprovalTime>(({ unit, hours }) => ({ unit, approved: hours.length, averageHours: Math.round(hours.reduce((sum, value) => sum + value, 0) / hours.length), longestHours: Math.round(Math.max(...hours)) }))
    .sort((a, b) => b.averageHours - a.averageHours);
  return { body: paginate(rows, context.query) };
};

/** Approved requisitions, by unit and item. A cash advance counts as one item. */
const reportSpend = (context: Context): Result => {
  requireView(context);
  const rows = new Map<string, RequisitionSpend>();
  for (const request of visible(context)) {
    if (request.status !== "approved") continue;
    const unit = unitOf(context.store, request);
    const spent = request.info.advance?.accepted ? request.info.advance.retirement!.receipts.reduce((sum, receipt) => sum + receipt.amount, 0) : request.amount!;
    const lines = request.info.advance
      ? [{ description: REQUISITION_TYPES.advance.name, unitOfMeasure: "advance", quantity: 1, amount: spent }]
      : request.info.lines.map((line) => ({ ...line, amount: Math.round(line.quantity * line.unitCost) }));
    for (const line of lines) {
      const id = `${unit.id}/${line.description.toLowerCase()}/${line.unitOfMeasure.toLowerCase()}`;
      const row = rows.get(id) ?? { id, unit, item: line.description, unitOfMeasure: line.unitOfMeasure, quantity: 0, requests: 0, amount: 0 };
      rows.set(id, { ...row, quantity: row.quantity + line.quantity, requests: row.requests + 1, amount: row.amount + line.amount });
    }
  }
  return { body: paginate([...rows.values()].sort((a, b) => b.amount - a.amount), context.query) };
};

// ---- Spending limits

const budgetLines = (store: MockStore) => [...new Set(store.spendingLimits.map((limit) => limit.budgetLine))].sort((a, b) => a.localeCompare(b));

const listLimits = (context: Context): Result => {
  const { store, session, query } = context;
  if (!session.can("requisition.limits.view")) throw forbidden();
  const isInPlace = placeFilter(store, query);
  const rows = store.spendingLimits
    .filter((limit) => session.can("requisition.limits.view", { orgPath: orgPath(store, limit.org_node_id) }) && isInPlace(limit.org_node_id))
    .map((limit) => toLimit(store, limit))
    .sort((a, b) => a.unit.name.localeCompare(b.unit.name) || a.budgetLine.localeCompare(b.budgetLine));
  const page = paginate(rows, query);
  return { body: { data: page.data, meta: { ...page.meta, budgetLines: budgetLines(store) } } satisfies SpendingLimits };
};

const amount = z.int({ error: "Enter the limit." }).nonnegative("Enter an amount of zero or more.");
const reason = text("Write why the limit is set or changed.").max(500, "Shorten the reason to 500 characters or fewer.");

const addLimit = (context: Context): Result => {
  const { store, session, body } = context;
  if (!session.can("requisition.limits.create")) throw forbidden();
  const input = parse(z.object({ org_node_id: text("Choose a unit."), budgetLine: text("Enter a budget line.").max(60, "Shorten the name to 60 characters or fewer."), amount, reason }), body);
  const node = findNode(store, input.org_node_id);
  if (!node || (node.kind !== "unit" && node.kind !== "office")) throw invalid({ org_node_id: ["Choose a unit."] });
  if (!session.can("requisition.limits.create", { orgPath: node.path })) throw forbidden();
  // The same words in another case are the same budget line.
  const budgetLine = budgetLines(store).find((name) => name.toLowerCase() === input.budgetLine.toLowerCase()) ?? input.budgetLine;
  if (store.spendingLimits.some((limit) => limit.org_node_id === node.id && limit.budgetLine === budgetLine)) throw invalid({ budgetLine: [`${node.name} already has a limit for ${budgetLine}. Change that one.`] });
  const limit = {
    id: `SL-${String(store.spendingLimits.length + 1).padStart(4, "0")}`, org_node_id: node.id, budgetLine, amount: input.amount, spentBefore: 0, sample: false,
    history: [{ ...act(context), from: null, to: input.amount, reason: input.reason }],
  };
  store.spendingLimits.push(limit);
  return { status: 201, body: { data: toLimit(store, limit) } };
};

const changeLimit = (context: Context): Result => {
  const { store, session, params, body } = context;
  if (!session.can("requisition.limits.edit")) throw forbidden();
  const limit = store.spendingLimits.find((item) => item.id === params.id);
  if (!limit) throw notFound();
  if (!session.can("requisition.limits.edit", { orgPath: orgPath(store, limit.org_node_id) })) throw forbidden();
  const input = parse(z.object({ amount, reason }), body);
  const { used } = limitFigures(store, limit);
  if (input.amount < used) throw invalid({ amount: [`${formatMoney(used)} is already used. Enter that amount or more.`] });
  limit.history.push({ ...act(context), from: limit.amount, to: input.amount, reason: input.reason });
  Object.assign(limit, { amount: input.amount, sample: false });
  return { body: { data: toLimit(store, limit) } };
};

export const requisitionRoutes: MockRoute[] = [
  { method: "GET", path: "/requisitions/form", handle: getFormInfo },
  { method: "GET", path: "/requisitions/drafts", handle: listDrafts },
  { method: "GET", path: "/requisitions/advances", handle: listAdvances },
  { method: "GET", path: "/requisitions/reports/open", handle: reportOpen },
  { method: "GET", path: "/requisitions/reports/approval-time", handle: reportApprovalTime },
  { method: "GET", path: "/requisitions/reports/spend", handle: reportSpend },
  { method: "GET", path: "/requisitions", handle: list },
  { method: "POST", path: "/requisitions", handle: addRequisition },
  { method: "PUT", path: "/requisitions/:id", handle: resend },
  { method: "POST", path: "/requisitions/:id/cancel", handle: cancel },
  { method: "POST", path: "/requisitions/:id/start", handle: start },
  { method: "POST", path: "/requisitions/:id/supplies", handle: supply },
  { method: "POST", path: "/requisitions/:id/release", handle: release },
  { method: "POST", path: "/requisitions/:id/retirement", handle: retire },
  { method: "POST", path: "/requisitions/:id/retirement/decision", handle: review },
  { method: "GET", path: "/spending-limits", handle: listLimits },
  { method: "POST", path: "/spending-limits", handle: addLimit },
  { method: "PATCH", path: "/spending-limits/:id", handle: changeLimit },
];
