import { z } from "zod";
import type { InboxResponse, InboxTab } from "@/lib/api/types";
import { type Permission, isWithin } from "@/lib/permissions";
import { type Context, HttpError, type MockRoute, type Result, forbidden, grantsFor, invalid, paginate, parse, text } from "@/lib/mock/http";
import { formatDate, formatDateRange, formatMoney } from "@/lib/format";
import { isLeave, statusOf } from "@/lib/mock/leave";
import { findLimit, isRequisition, limitFigures } from "@/lib/mock/requisitions";
import { notify } from "@/lib/mock/notify";
import { MODULE_NAMES, type MockRequest, activeDelegation, currentStep, decide, holderOf, inboxFor, isInvolved, toDetail, toItem } from "@/lib/mock/requests";
import { isVoucher, mayUse, waitingTopUp } from "@/lib/mock/vouchers";
import { type MockStore, findNode, orgPath, toRef } from "@/lib/mock/store";

const TABS: InboxTab[] = ["waiting", "done", "delegated"];
const DAY = 86_400_000;

const getShellSummary = ({ store, session: { person } }: Context): Result => {
  const delegation = activeDelegation(store, person.id);
  return {
    body: {
      data: {
        approvalsWaiting: inboxFor(store, person.id, "waiting").length,
        unreadNotifications: store.notifications.filter((item) => item.personId === person.id && !item.read).length,
        delegation: delegation ? { deputyName: toRef(store, delegation.deputyId)!.name, endDate: delegation.endDate } : null,
      },
    },
  };
};

const listInbox = ({ store, session: { person }, query }: Context): Result => {
  const tab = parse(z.enum(["waiting", "done", "delegated"], { error: "Choose a tab." }), query.get("tab") ?? "waiting");
  const nodeId = query.get("orgNodeId");
  const node = nodeId ? findNode(store, nodeId) : undefined;
  if (nodeId && !node) throw invalid({ orgNodeId: ["Choose a unit."] });
  const type = query.get("module");
  const olderThanDays = Number(query.get("olderThanDays") ?? 0);
  const latest = new Date(Date.now() - olderThanDays * DAY).toISOString();

  const items = inboxFor(store, person.id, tab)
    .filter(({ request, at }) => (!type || request.module === type) && (!node || isWithin(orgPath(store, request.org_node_id), node.path)) && (!olderThanDays || at <= latest))
    .map(({ request }) => toItem(store, request));
  const page = paginate(items, query);
  const counts = Object.fromEntries(TABS.map((name) => [name, inboxFor(store, person.id, name).length])) as Record<InboxTab, number>;
  return { body: { data: page.data, meta: { ...page.meta, counts } } satisfies InboxResponse };
};

const ADDRESSES = { leave: "leave", requisition: "requisitions", voucher: "vouchers" } as const;
/** Where the requester opens it. */
export const addressOf = (request: MockRequest) => `/${ADDRESSES[request.module]}/${request.id}`;

export function readRequest({ store, session, params }: Context): MockRequest {
  const request: MockRequest | undefined = store.requests.find((item) => item.id === params.id);
  const mayView =
    request !== undefined && (isInvolved(store, request, session.person.id) || (isVoucher(request) ? mayUse(store, session, request, "voucher.view") : session.can(`${request.module}.view` satisfies Permission, { orgPath: orgPath(store, request.org_node_id) })));
  // The same answer for "missing" and "not allowed", so reference numbers cannot be probed.
  if (!mayView) throw forbidden();
  return request;
}

const getRequest = (context: Context): Result => {
  const request = readRequest(context);
  return { body: { data: toDetail(context.store, request, context.session) } };
};

const PAST = { approve: "approved", return: "returned to you for changes", decline: "declined" } as const;

const decideRequest = (context: Context): Result => {
  const { store, session, body } = context;
  const request = readRequest(context);
  const me = session.person.id;
  const { stepId, action, comment } = parse(
    z.object({
      stepId: text("Open the request again and retry."),
      action: z.enum(["approve", "return", "decline"], { error: "Choose approve, return or decline." }),
      comment: z.string().trim().max(1000, "Shorten the comment to 1,000 characters or fewer.").default(""),
    }),
    body,
  );
  const step = currentStep(request);
  const asked = request.steps.find((candidate) => candidate.id === stepId);
  if (asked?.actedById) throw new HttpError(409, `${toRef(store, asked.actedById)!.name} has already acted on this request.`);
  if (!step || step.id !== stepId || holderOf(store, request, step) !== me || request.requesterId === me) throw forbidden();
  // The guest house says whether there is room. It does not decide on the visit.
  if (request.status === "awaiting_room_check" && action === "decline") throw forbidden();
  if (action !== "approve" && !comment) throw invalid({ comment: [action === "return" ? "Write a comment that says what needs to change." : "Write a comment that says why."] });

  // Approving the last step takes the money from the limit, so two requests cannot spend the same money.
  if (action === "approve" && isRequisition(request) && !request.steps.some((candidate) => candidate.state === "waiting")) {
    const limit = findLimit(store, request.org_node_id, request.info.budgetLine);
    const over = limit ? (request.amount ?? 0) - limitFigures(store, limit).remaining : 0;
    if (over > 0) throw invalid({ form: [`This is ${formatMoney(over)} over the limit for ${request.info.budgetLine}. Return it to be reduced, or change the limit first.`] });
  }
  const topUp = isVoucher(request) ? waitingTopUp(request.info) : null;
  decide(store, request, { action, actorId: me, comment: comment || null, at: new Date().toISOString() });

  const name = `${MODULE_NAMES[request.module]} ${request.id}`;
  const next = currentStep(request);
  if (topUp) {
    if (next) notify(store, holderOf(store, request, next)!, "approval_waiting", `A top-up of guest voucher ${request.id} needs your approval`, `/approvals?item=${request.id}`);
    else for (const personId of new Set([topUp.byId, request.requesterId])) notify(store, personId, "voucher_update", `The top-up of guest voucher ${request.id} was ${action === "approve" ? "approved" : action === "return" ? "returned" : "declined"}`, addressOf(request));
  } else if (next) notify(store, holderOf(store, request, next)!, "approval_waiting", `${name} needs your approval`, `/approvals?item=${request.id}`);
  else notify(store, request.requesterId, "request_decided", `${name} was ${PAST[action]}`, addressOf(request));
  if (isLeave(request) && request.status === "approved" && request.info.reliefOfficerId) {
    // Says who and when, never which type of leave.
    const { start, end, reliefOfficerId } = request.info;
    notify(store, reliefOfficerId, "leave_update", `You cover for ${toRef(store, request.requesterId)!.name}, ${formatDateRange(start, end)}`, "/leave/calendar");
  }
  if (isRequisition(request) && request.status === "approved" && request.info.advance) {
    for (const personId of peopleWho(store, "requisition.advances.manage")) if (personId !== request.requesterId) notify(store, personId, "requisition_update", `Cash advance ${request.id} is ready to be released`, `/requisitions/${request.id}`);
  }
  if (isVoucher(request) && request.status === "approved" && !next && !topUp) {
    for (const personId of peopleWho(store, "voucher.charge")) if (personId !== me) notify(store, personId, "voucher_update", `Guest voucher ${request.id} is approved. The guest arrives on ${formatDate(request.info.start)}`, addressOf(request));
  }
  return { body: { data: toDetail(store, request, session) } };
};

/** Active people who hold a permission anywhere. */
export const peopleWho = (store: MockStore, permission: Permission) => store.people.filter((person) => person.status === "active" && grantsFor(store, person).some((grant) => grant.permission === permission)).map((person) => person.id);

const OPEN = ["awaiting_approval", "awaiting_room_check", "checked_in", "awaiting_signatures", "returned", "awaiting_resumption", "being_fulfilled", "partly_fulfilled", "released", "overdue", "retirement_submitted"];

/** The person's own unfinished requests, newest first. */
const listMyRequests = ({ store, session, query }: Context): Result => {
  const items = store.requests
    .filter((request) => request.requesterId === session.person.id && OPEN.includes(statusOf(request)))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .map((request) => toItem(store, request));
  return { body: paginate(items, query) };
};

export const inboxRoutes: MockRoute[] = [
  { method: "GET", path: "/me/summary", handle: getShellSummary },
  { method: "GET", path: "/me/requests", handle: listMyRequests },
  { method: "GET", path: "/approvals", handle: listInbox },
  { method: "GET", path: "/approvals/:id", handle: getRequest },
  { method: "POST", path: "/approvals/:id/decision", handle: decideRequest },
];
