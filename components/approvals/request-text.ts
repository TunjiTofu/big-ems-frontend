import type { ApprovalDetail, ApprovalItem, ApprovalStep } from "@/lib/api/types";
import { formatDate, formatDateRange, formatDateTime, formatMoney } from "@/lib/format";
import { requestName } from "@/modules/registry";

export const requestTitle = ({ module, id }: Pick<ApprovalItem, "module" | "id">) => `${requestName(module)} ${id}`;

const ADDRESSES = { leave: "leave", requisition: "requisitions", voucher: "vouchers" } as const;
/** Where the requester opens it. */
export const requestAddress = ({ module, id }: Pick<ApprovalItem, "module" | "id">) => `/${ADDRESSES[module]}/${id}`;

/** Extra money asked for during a stay. The signatories decide on that, not on the whole voucher. */
export const topUpOf = (info?: ApprovalDetail["info"]) => (info?.kind === "voucher" ? (info.topUps.find(({ state }) => state === "waiting") ?? null) : null);

/** What a decision is about: the amount, or the dates where there is no amount. */
export function subjectOf({ amount, dates, info }: Pick<ApprovalItem, "amount" | "dates"> & { info?: ApprovalDetail["info"] }): string {
  const topUp = topUpOf(info);
  if (topUp) return `${formatMoney(topUp.amount)} more`;
  if (amount !== null) return formatMoney(amount);
  return dates ? formatDateRange(dates.start, dates.end) : "";
}

export const currentStepOf = (item: Pick<ApprovalItem, "steps">): ApprovalStep | null => item.steps.find((step) => step.state === "current") ?? null;

const describe = (step: ApprovalStep) => (step.person ? `${step.person.name}, ${step.role}` : step.role);

/** Who decides after the current step, or null when it is the last one. */
export function nextApproverOf(item: Pick<ApprovalItem, "steps">): string | null {
  const next = item.steps.find((step) => step.state === "waiting");
  return next ? describe(next) : null;
}

/** One line that says what happens next. */
export function whatHappensNext(item: ApprovalItem & { info?: ApprovalDetail["info"] }, viewerId: string): string {
  const isMine = item.requester.id === viewerId;
  const step = currentStepOf(item);
  if (step) {
    const due = step.deadlineAt ? ` A decision is due by ${formatDateTime(step.deadlineAt)}.` : "";
    if (item.status === "awaiting_room_check") {
      return step.person?.id === viewerId ? `Check that the rooms and halls are free on these dates, then confirm.${due}` : `The guest house confirms the rooms first. This is with ${describe(step)}.${due}`;
    }
    if (topUpOf(item.info)) return step.person?.id === viewerId ? `The guest house asks for more money for this stay. This is waiting for your decision.${due}` : `The top-up is with ${describe(step)}. The stay goes on.${due}`;
    if (step.person?.id === viewerId) return `This is waiting for your decision${step.signedFor ? `, for ${step.signedFor}` : ""}.${due}`;
    return `This is with ${describe(step)}${step.signedFor ? `, signing for ${step.signedFor}` : ""}.${due}`;
  }
  const actions = item.info?.kind === "requisition" ? item.info.actions : [];
  if (actions.includes("release")) return "Everyone has approved this. Pay out the money, then mark it as released.";
  if (actions.includes("review")) return "Check the receipts, then accept them or return them.";
  switch (item.status) {
    case "returned":
      return isMine ? "This was returned to you. Change it and send it again." : `This is with ${item.requester.name}, who can change it and send it again.`;
    case "declined":
      return "This request has ended. A new request is needed to ask again.";
    case "awaiting_settlement":
      return item.info?.kind === "voucher" ? `The guest has left. Group Finance records the payment from ${item.info.payer} next.` : "Group Finance records the payment next.";
    case "checked_in":
      return `The guest is at the guest house until ${formatDate(item.dates!.end)}.`;
    case "expired":
      return `Nobody checked in by ${formatDate(item.dates!.end)}, so this voucher can no longer be used.`;
    case "settled":
      return item.info?.kind === "voucher" && !item.info.settlement ? "Nothing was charged, so there is nothing to pay." : "The payment is recorded. Nothing more is needed.";
    case "cancelled":
      return `${isMine ? "You" : item.requester.name} cancelled this request.${item.module === "leave" ? " The days are back in the balance." : ""}`;
    case "on_leave":
      return `${isMine ? "You are" : `${item.requester.name} is`} on leave until ${formatDate(item.dates!.end)}.`;
    case "awaiting_resumption":
      return isMine ? "Your leave has ended. Confirm the day you came back to work." : "The leave has ended. Nobody has confirmed the return yet.";
    case "completed":
      return "The leave has ended and the return is confirmed. Nothing more is needed.";
    case "being_fulfilled":
      return "Someone is working on this. Nothing has been supplied yet.";
    case "partly_fulfilled":
      return "Part of this has been supplied. The rest is still to come.";
    case "fulfilled":
      return "Everything has been supplied. Nothing more is needed.";
    case "released":
      return isMine ? "You have the money. Add your receipts to retire this advance." : `The money is released. ${item.requester.name} retires it with receipts.`;
    case "overdue":
      return isMine ? "This advance is overdue. Add your receipts to retire it. You cannot ask for another one until you do." : `This advance is overdue. ${item.requester.name} has to retire it with receipts.`;
    case "retirement_submitted":
      return "Group Finance checks the receipts next.";
    case "retired":
      return "Group Finance has accepted the receipts. Nothing more is needed.";
    default:
      if (item.info?.kind === "requisition" && item.info.advance) return "Everyone has approved this. Group Finance releases the money next.";
      if (item.module === "requisition") return "Everyone has approved this. The money is set aside from the limit.";
      if (item.module === "voucher") return `Everyone has approved this. The guest house expects the guest on ${formatDate(item.dates!.start)}.`;
      return item.dates ? `Everyone has approved this. It starts on ${formatDate(item.dates.start)}.` : "Everyone has approved this.";
  }
}

/** Confirms a decision once the server has accepted it: "Requisition RQ-0031 approved. It is now with …". */
export function decisionMessage(item: ApprovalItem & { info?: ApprovalDetail["info"] }): string {
  const title = requestTitle(item);
  const decided = item.status === "checked_in" && item.info?.kind === "voucher" ? item.info.topUps.at(-1) : null;
  if (decided && decided.state !== "waiting") return `The top-up of ${title.toLowerCase().replace("gv-", "GV-")} is ${decided.state}. The guest house is told.`;
  const step = currentStepOf(item);
  const signed = item.steps.filter(({ state }) => state === "done").at(-1);
  if (signed?.role === "Guest house") return `Rooms confirmed for ${title.toLowerCase().replace("gv-", "GV-")}.${step ? ` It is now with ${describe(step)}.` : " It can be used again."}`;
  if (step) return `${title} approved. It is now with ${describe(step)}.`;
  if (item.status === "returned") return `${title} returned to ${item.requester.name}.`;
  if (item.status === "declined") return `${title} declined. ${item.requester.name} can see your comment.`;
  return `${title} approved. No more approvals are needed.`;
}
