import { type ApiOptions, request } from "@/lib/api/client";
import type { ApprovalDetail, AwayPerson, ItemResponse, LeaveBalance, LeaveCalendar, LeaveFormInfo, LeaveInput, LeaveItem, LeaveLiability, LeavePlan, LeavePlanEntry, LeaveTaken, ListResponse, PersonChoice, RequestStatus, Settings, TeamLeaveBalance } from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";

export const listMyLeaveBalances = (options?: ApiOptions) => request<ItemResponse<LeaveBalance[]>>("/leave/balances", {}, options);
/** `requestId` leaves that request out of the balance and the overlap check, while it is being changed. */
export const getLeaveForm = (requestId?: string, options?: ApiOptions) => request<ItemResponse<LeaveFormInfo>>("/leave/form", { query: { requestId } }, options);
/** People in the same unit who can cover. */
export const findReliefOfficers = (search: string, options?: ApiOptions) =>
  request<ListResponse<PersonChoice>>("/leave/relief-officers", { query: { search, perPage: 20 } }, options);

export type LeaveQuery = { scope?: "team"; status?: RequestStatus; type?: string; orgNodeId?: string; late?: true; page?: number; perPage?: number };
/** The person's own requests, or with `scope: "team"` those of the people they oversee. */
export const listLeaveRequests = (query: LeaveQuery = {}, options?: ApiOptions) => request<ListResponse<LeaveItem>>("/leave/requests", { query }, options);

const address = (id: string, action = "") => `/leave/requests/${encodeURIComponent(id)}${action}`;
export const sendLeaveRequest = (input: LeaveInput, options?: ApiOptions) =>
  request<ItemResponse<ApprovalDetail>>("/leave/requests", { method: "POST", body: input }, options);
/** Changes a returned request and sends it again. */
export const resendLeaveRequest = (id: string, input: LeaveInput, options?: ApiOptions) =>
  request<ItemResponse<ApprovalDetail>>(address(id), { method: "PUT", body: input }, options);
export const cancelLeave = (id: string, options?: ApiOptions) => request<ItemResponse<ApprovalDetail>>(address(id, "/cancel"), { method: "POST" }, options);
export const confirmReturn = (id: string, returnedOn: CalendarDate, options?: ApiOptions) =>
  request<ItemResponse<ApprovalDetail>>(address(id, "/return"), { method: "POST", body: { returnedOn } }, options);
export const recallFromLeave = (id: string, input: { returnOn: CalendarDate; reason: string }, options?: ApiOptions) =>
  request<ItemResponse<ApprovalDetail>>(address(id, "/recall"), { method: "POST", body: input }, options);

/** People on approved leave between two dates. Never says which type of leave. */
export const listAway = (query: { from: CalendarDate; to: CalendarDate; orgNodeId?: string; page?: number; perPage?: number }, options?: ApiOptions) =>
  request<ListResponse<AwayPerson>>("/leave/away", { query }, options);
/** `month` is `2027-01`. */
export const getLeaveCalendar = (query: { month: string; orgNodeId?: string }, options?: ApiOptions) =>
  request<ItemResponse<LeaveCalendar>>("/leave/calendar", { query }, options);

export const getLeavePlan = (query: { year: number; orgNodeId?: string }, options?: ApiOptions) => request<ItemResponse<LeavePlan>>("/leave/plan", { query }, options);
export const addLeavePlan = (input: { start: CalendarDate; end: CalendarDate }, options?: ApiOptions) =>
  request<ItemResponse<LeavePlanEntry>>("/leave/plan", { method: "POST", body: input }, options);
export const removeLeavePlan = (id: string, options?: ApiOptions) => request<void>(`/leave/plan/${encodeURIComponent(id)}`, { method: "DELETE" }, options);
export const decideLeavePlan = (id: string, input: { action: "agree" | "ask_change"; comment: string }, options?: ApiOptions) =>
  request<ItemResponse<LeavePlanEntry>>(`/leave/plan/${encodeURIComponent(id)}/decision`, { method: "POST", body: input }, options);

type TeamQuery = { orgNodeId?: string; page?: number; perPage?: number };
export const listTeamBalances = (query: TeamQuery & { noLeave?: true }, options?: ApiOptions) => request<ListResponse<TeamLeaveBalance>>("/leave/team/balances", { query }, options);
export const listLeaveTaken = (query: TeamQuery, options?: ApiOptions) => request<ListResponse<LeaveTaken>>("/leave/reports/taken", { query }, options);
export const listLeaveLiability = (query: TeamQuery, options?: ApiOptions) => request<ListResponse<LeaveLiability>>("/leave/reports/liability", { query }, options);

export const getLeaveSettings = (options?: ApiOptions) => request<ItemResponse<Settings["leave"]>>("/settings/leave", {}, options);
export const getCalendarSettings = (options?: ApiOptions) => request<ItemResponse<Settings["calendar"]>>("/settings/calendar", {}, options);
type Values<T extends Record<string, { value: unknown }>> = { [Key in keyof T]?: T[Key]["value"] };
/** Only the figures given change. */
export const saveLeaveSettings = (changes: Values<Settings["leave"]>, options?: ApiOptions) =>
  request<ItemResponse<Settings["leave"]>>("/settings/leave", { method: "PATCH", body: changes }, options);
export const saveCalendarSettings = (changes: Values<Settings["calendar"]>, options?: ApiOptions) =>
  request<ItemResponse<Settings["calendar"]>>("/settings/calendar", { method: "PATCH", body: changes }, options);
