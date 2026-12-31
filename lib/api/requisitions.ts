import { type ApiOptions, request } from "@/lib/api/client";
import type { AdvanceList, AdvanceTab, ApprovalDetail, ApprovalTime, ItemResponse, ListResponse, OpenRequisition, RequestStatus, RequisitionDraft, RequisitionFormInfo, RequisitionInput, RequisitionItem, RequisitionSpend, RequisitionTypeId, RetirementInput, SpendingLimit, SpendingLimits } from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";

/** `requestId` leaves that request out of the limits, while it is being changed. */
export const getRequisitionForm = (requestId?: string, options?: ApiOptions) => request<ItemResponse<RequisitionFormInfo>>("/requisitions/form", { query: { requestId } }, options);
/** Unfinished requisitions, at most one of each type. */
export const listRequisitionDrafts = (options?: ApiOptions) => request<ItemResponse<RequisitionDraft[]>>("/requisitions/drafts", {}, options);

export type RequisitionQuery = { scope: "mine" | "unit" | "all"; status?: RequestStatus; type?: RequisitionTypeId; orgNodeId?: string; page?: number; perPage?: number };
export const listRequisitions = (query: RequisitionQuery, options?: ApiOptions) => request<ListResponse<RequisitionItem>>("/requisitions", { query }, options);

const address = (id: string, action = "") => `/requisitions/${encodeURIComponent(id)}${action}`;
const post = (path: string, body: object | undefined, options?: ApiOptions) => request<ItemResponse<ApprovalDetail>>(path, { method: "POST", body }, options);

export const sendRequisition = (input: RequisitionInput, options?: ApiOptions) => post("/requisitions", input, options);
/** Changes a returned requisition and sends it again. */
export const resendRequisition = (id: string, input: RequisitionInput, options?: ApiOptions) => request<ItemResponse<ApprovalDetail>>(address(id), { method: "PUT", body: input }, options);
export const cancelRequisition = (id: string, options?: ApiOptions) => post(address(id, "/cancel"), undefined, options);
export const startRequisition = (id: string, options?: ApiOptions) => post(address(id, "/start"), undefined, options);
export const recordSupply = (id: string, input: { date: CalendarDate; note: string; lines: { lineId: string; quantity: number }[] }, options?: ApiOptions) => post(address(id, "/supplies"), input, options);

export const releaseAdvance = (id: string, input: { on: CalendarDate; reference: string }, options?: ApiOptions) => post(address(id, "/release"), input, options);
export const retireAdvance = (id: string, input: RetirementInput & { nothingSpent: boolean }, options?: ApiOptions) => post(address(id, "/retirement"), input, options);
export const reviewRetirement = (id: string, input: { action: "accept" | "return"; comment: string }, options?: ApiOptions) => post(address(id, "/retirement/decision"), input, options);
export type AdvanceQuery = { tab: AdvanceTab; orgNodeId?: string; page?: number; perPage?: number };
export const listAdvances = (query: AdvanceQuery, options?: ApiOptions) => request<AdvanceList>("/requisitions/advances", { query }, options);

type ReportQuery = { orgNodeId?: string; page?: number; perPage?: number };
export const reportOpenRequisitions = (query: ReportQuery, options?: ApiOptions) => request<ListResponse<OpenRequisition>>("/requisitions/reports/open", { query }, options);
export const reportApprovalTime = (query: ReportQuery, options?: ApiOptions) => request<ListResponse<ApprovalTime>>("/requisitions/reports/approval-time", { query }, options);
export const reportSpend = (query: ReportQuery, options?: ApiOptions) => request<ListResponse<RequisitionSpend>>("/requisitions/reports/spend", { query }, options);

export const listSpendingLimits = (query: ReportQuery, options?: ApiOptions) => request<SpendingLimits>("/spending-limits", { query }, options);
export const addSpendingLimit = (input: { org_node_id: string; budgetLine: string; amount: number; reason: string }, options?: ApiOptions) =>
  request<ItemResponse<SpendingLimit>>("/spending-limits", { method: "POST", body: input }, options);
export const changeSpendingLimit = (id: string, input: { amount: number; reason: string }, options?: ApiOptions) =>
  request<ItemResponse<SpendingLimit>>(`/spending-limits/${encodeURIComponent(id)}`, { method: "PATCH", body: input }, options);
