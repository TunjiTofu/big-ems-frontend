import { type ApiOptions, request } from "@/lib/api/client";
import type { DemoPerson, ItemResponse, ListResponse, Me, ShellSummary } from "@/lib/api/types";

export const getMe = (options?: ApiOptions) => request<ItemResponse<Me>>("/me", {}, options);

/** The counts beside Approvals and Notifications. */
export const getShellSummary = (options?: ApiOptions) =>
  request<ItemResponse<ShellSummary>>("/me/summary", {}, options);
export const acceptPrivacyNotice = (options?: ApiOptions) =>
  request<void>("/me/privacy-notice", { method: "POST" }, options);

/** Demo sign-in only. These three do not exist when the mock API is off. */
export const listDemoPeople = (options?: ApiOptions) =>
  request<ListResponse<DemoPerson>>("/session/people", {}, options);
export const startDemoSession = (personId: string, options?: ApiOptions) =>
  request<ItemResponse<Me>>("/session", { method: "POST", body: { personId } }, options);
export const endDemoSession = (options?: ApiOptions) =>
  request<void>("/session", { method: "DELETE" }, options);
