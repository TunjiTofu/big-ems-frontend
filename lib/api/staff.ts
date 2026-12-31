import { type ApiOptions, request } from "@/lib/api/client";
import type {
  EmploymentType,
  ExitInfo,
  ItemResponse,
  LeaveBalance,
  LeaveItem,
  ListMeta,
  NewStaffInput,
  PayDetails,
  StaffChangeInput,
  StaffDetail,
  StaffDocumentInput,
  StaffFormInfo,
  ListResponse,
  PersonStatus,
  PersonSummary,
} from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";

export type StaffQuery = {
  search?: string;
  /** Any organisation node; includes everything below it. */
  orgNodeId?: string;
  employmentType?: EmploymentType;
  status?: PersonStatus;
  sort?: "name" | "-name" | "staffNo" | "-staffNo";
  page?: number;
  perPage?: number;
};

const TYPES: EmploymentType[] = ["permanent", "contract", "casual", "student_worker", "intern"];
const SORTS = ["name", "-name", "staffNo", "-staffNo"] as const;
/** Reads the directory's address: `?unit=bookshop&department=bk-books&type=casual&status=active&sort=-name&page=2`. */
export function readStaffAddress(params: URLSearchParams, unitId: string | null): StaffQuery {
  const unit = params.get("unit") ?? unitId;
  const page = Number(params.get("page"));
  return {
    orgNodeId: unit && unit !== "all" ? (params.get("department") ?? unit) : undefined,
    employmentType: TYPES.find((type) => type === params.get("type")),
    status: (["active", "ended"] as const).find((status) => status === params.get("status")),
    sort: SORTS.find((sort) => sort === params.get("sort")),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

export const listStaff = (query: StaffQuery = {}, options?: ApiOptions) =>
  request<ListResponse<PersonSummary>>("/staff", { query }, options);

const address = (id: string, rest = "") => `/staff/${encodeURIComponent(id)}${rest}`;
export const getStaffMember = (id: string, options?: ApiOptions) => request<ItemResponse<StaffDetail>>(address(id), {}, options);
/** Shows the full bank, tax and pension numbers. Each call is recorded in the audit log. */
export const showPayDetails = (id: string, options?: ApiOptions) => request<ItemResponse<PayDetails>>(address(id, "/pay/show"), { method: "POST" }, options);
export const getStaffLeave = (id: string, query: { page?: number } = {}, options?: ApiOptions) =>
  request<{ data: { balances: LeaveBalance[]; requests: LeaveItem[] }; meta: ListMeta }>(address(id, "/leave"), { query }, options);

export const getStaffForm = (options?: ApiOptions) => request<ItemResponse<StaffFormInfo>>("/staff/form", {}, options);
export const addStaffMember = (input: NewStaffInput, options?: ApiOptions) => request<ItemResponse<StaffDetail>>("/staff", { method: "POST", body: input }, options);
/** Adds a dated entry to the history. It takes effect on its date. */
export const changeEmployment = (id: string, input: StaffChangeInput, options?: ApiOptions) =>
  request<ItemResponse<StaffDetail>>(address(id, "/changes"), { method: "POST", body: input }, options);
export const addStaffDocument = (id: string, input: StaffDocumentInput, options?: ApiOptions) =>
  request<ItemResponse<StaffDetail>>(address(id, "/documents"), { method: "POST", body: input }, options);

export const getExitInfo = (id: string, options?: ApiOptions) => request<ItemResponse<ExitInfo>>(address(id, "/exit"), {}, options);
export const endEmployment = (id: string, input: { lastDay: CalendarDate; reason: string; done: string[] }, options?: ApiOptions) =>
  request<ItemResponse<StaffDetail>>(address(id, "/exit"), { method: "POST", body: input }, options);
export const saveExitTasks = (id: string, done: string[], options?: ApiOptions) =>
  request<ItemResponse<StaffDetail>>(address(id, "/exit/tasks"), { method: "PUT", body: { done } }, options);
