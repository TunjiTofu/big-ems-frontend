import { type ApiOptions, request } from "@/lib/api/client";
import type { ApproverChoice, CorrectionRequest, Delegation, DelegationInput, ItemResponse, ListResponse, NotificationPreferences, PersonChoice } from "@/lib/api/types";

/** The signed-in approver's own deputies. */
export const listMyDelegations = (options?: ApiOptions) => request<ListResponse<Delegation>>("/me/delegations", {}, options);
/** Everybody's deputies, for those who assign them. */
export const listDelegations = (options?: ApiOptions) => request<ListResponse<Delegation>>("/delegations", { query: { perPage: 100 } }, options);
export const addDelegation = (input: DelegationInput, options?: ApiOptions) =>
  request<ItemResponse<Delegation>>("/delegations", { method: "POST", body: input }, options);
export const endDelegation = (id: string, options?: ApiOptions) =>
  request<void>(`/delegations/${encodeURIComponent(id)}`, { method: "DELETE" }, options);
export const findApprovers = (search: string, options?: ApiOptions) =>
  request<ListResponse<ApproverChoice>>("/delegations/approvers", { query: { search, perPage: 20 } }, options);
/** People who may stand in for this approver. */
export const findDeputies = (approverId: string, search: string, options?: ApiOptions) =>
  request<ListResponse<PersonChoice>>("/delegations/deputies", { query: { approverId, search, perPage: 20 } }, options);

export const getNotificationPreferences = (options?: ApiOptions) =>
  request<ItemResponse<NotificationPreferences>>("/me/notification-preferences", {}, options);
export const saveNotificationPreferences = (preferences: NotificationPreferences, options?: ApiOptions) =>
  request<ItemResponse<NotificationPreferences>>("/me/notification-preferences", { method: "PUT", body: preferences }, options);

export const listCorrections = (options?: ApiOptions) => request<ListResponse<CorrectionRequest>>("/me/corrections", {}, options);
export const requestCorrection = (input: { field: string; details: string }, options?: ApiOptions) =>
  request<ItemResponse<CorrectionRequest>>("/me/corrections", { method: "POST", body: input }, options);
