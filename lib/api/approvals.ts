import { type ApiOptions, request } from "@/lib/api/client";
import type {
  ApprovalAction,
  ApprovalDetail,
  ApprovalItem,
  ApprovalModule,
  ApprovalPreview,
  ApprovalPreviewInput,
  ApprovalRule,
  InboxResponse,
  InboxTab,
  ItemResponse,
  ListResponse,
} from "@/lib/api/types";

export type InboxQuery = {
  tab: InboxTab;
  module?: ApprovalModule;
  /** Any organisation node; includes everything below it. */
  orgNodeId?: string;
  olderThanDays?: number;
  page?: number;
};

export const listInbox = (query: InboxQuery, options?: ApiOptions) => request<InboxResponse>("/approvals", { query }, options);

export const getApproval = (id: string, options?: ApiOptions) =>
  request<ItemResponse<ApprovalDetail>>(`/approvals/${encodeURIComponent(id)}`, {}, options);

/** `stepId` says which step was on screen, so a decision never lands on a later one. */
export const decideApproval = (id: string, decision: { stepId: string; action: ApprovalAction; comment: string }, options?: ApiOptions) =>
  request<ItemResponse<ApprovalDetail>>(`/approvals/${encodeURIComponent(id)}/decision`, { method: "POST", body: decision }, options);

/** The signed-in person's own unfinished requests, from every module. */
export const listMyRequests = (query: { perPage?: number } = {}, options?: ApiOptions) =>
  request<ListResponse<ApprovalItem>>("/me/requests", { query }, options);

export const listApprovalRules = (options?: ApiOptions) =>
  request<ListResponse<ApprovalRule>>("/approval-rules", {}, options);

/** Who a request will go to, before it is sent. */
export const previewApproval = (input: ApprovalPreviewInput, options?: ApiOptions) =>
  request<ItemResponse<ApprovalPreview>>(
    "/approval-rules/preview",
    { method: "POST", body: input },
    options,
  );
