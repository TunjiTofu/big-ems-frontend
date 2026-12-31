import { type ApiOptions, request } from "@/lib/api/client";
import type {
  AccessChange, AccessChangeList, AccessResult, AccessReviewList, AccessReviewRow, AccessReviewTab, AccountDetail, AccountList, AccountState, ApprovalPreview, ApprovalPreviewInput, AuditEntry, AuditQuery, InviteInput, ItemResponse, ListResponse,
  NewUnitInput, OrgNodeDetail, RoleChangeCheck, RoleDetail, RoleGrantCheck, RoleGrantInput, RoleInput, RoleSummary, RuleBook, RuleInput, Settings, SystemSettingsInput, UnitTemplate,
} from "@/lib/api/types";

const account = (id: string) => `/admin/accounts/${id}`;
export const listAccounts = (query: { search?: string; state?: AccountState; role?: string; orgNodeId?: string; page?: number; perPage?: number }, options?: ApiOptions) => request<AccountList>("/admin/accounts", { query }, options);
export const getAccount = (id: string, options?: ApiOptions) => request<ItemResponse<AccountDetail>>(account(id), {}, options);
export const invitePerson = (body: InviteInput) => request<AccessResult<AccountDetail>>("/admin/accounts", { method: "POST", body });
export const inviteAgain = (id: string) => request<ItemResponse<AccountDetail>>(`${account(id)}/invitation`, { method: "POST" });
export const blockAccount = (id: string, reason: string) => request<ItemResponse<AccountDetail>>(`${account(id)}/block`, { method: "POST", body: { reason } });
export const unblockAccount = (id: string) => request<ItemResponse<AccountDetail>>(`${account(id)}/unblock`, { method: "POST" });
export const checkRoleGrant = (id: string, body: { roleId: string; orgNodeId: string | null }, options?: ApiOptions) => request<ItemResponse<RoleGrantCheck>>(`${account(id)}/roles/check`, { method: "POST", body }, options);
export const giveRole = (id: string, body: RoleGrantInput) => request<AccessResult<AccountDetail>>(`${account(id)}/roles`, { method: "POST", body });
export const endRole = (id: string, grantId: string) => request<ItemResponse<AccountDetail>>(`${account(id)}/roles/${grantId}/end`, { method: "POST" });

const role = (id: string) => `/admin/roles/${id}`;
export const listRoles = (options?: ApiOptions) => request<ListResponse<RoleSummary>>("/admin/roles", { query: { perPage: 100 } }, options);
export const getRole = (id: string, options?: ApiOptions) => request<ItemResponse<RoleDetail>>(role(id), {}, options);
export const addRole = (body: RoleInput) => request<AccessResult<RoleDetail>>("/admin/roles", { method: "POST", body });
export const checkRoleChange = (id: string, body: { permissions: string[] }) => request<ItemResponse<RoleChangeCheck>>(`${role(id)}/check`, { method: "POST", body });
export const changeRole = (id: string, body: RoleInput & { reason: string }) => request<AccessResult<RoleDetail>>(role(id), { method: "PUT", body });
export const retireRole = (id: string) => request<ItemResponse<RoleDetail>>(`${role(id)}/retire`, { method: "POST" });
export const bringRoleBack = (id: string) => request<ItemResponse<RoleDetail>>(`${role(id)}/bring-back`, { method: "POST" });
export const deleteRole = (id: string) => request<void>(role(id), { method: "DELETE" });

export const listAccessChanges = (query: { tab?: "waiting" | "decided"; page?: number }, options?: ApiOptions) => request<AccessChangeList>("/admin/access-changes", { query }, options);
export const decideAccessChange = (id: string, body: { action: "approve" | "decline"; comment: string }) => request<ItemResponse<AccessChange>>(`/admin/access-changes/${id}/decision`, { method: "POST", body });
export const withdrawAccessChange = (id: string) => request<ItemResponse<AccessChange>>(`/admin/access-changes/${id}/withdraw`, { method: "POST" });

export const getAccessReviews = (query: { tab?: AccessReviewTab; search?: string; page?: number }, options?: ApiOptions) => request<AccessReviewList>("/admin/access-reviews", { query }, options);
export const reviewAccess = (id: string, body: { decision: "keep" | "change"; note: string }) => request<ItemResponse<AccessReviewRow>>(`/admin/access-reviews/${id}`, { method: "POST", body });
export const keepAccessOf = (ids: string[]) => request<ItemResponse<{ done: number }>>("/admin/access-reviews/keep", { method: "POST", body: { ids } });

export const getOrganisation = (options?: ApiOptions) => request<ItemResponse<OrgNodeDetail[]>>("/admin/organisation", {}, options);
export const listUnitTemplates = (options?: ApiOptions) => request<ItemResponse<UnitTemplate[]>>("/admin/unit-templates", {}, options);
export const addUnit = (body: NewUnitInput) => request<ItemResponse<OrgNodeDetail>>("/admin/organisation/units", { method: "POST", body });
export const addDepartment = (body: { parentId: string; name: string }) => request<ItemResponse<OrgNodeDetail>>("/admin/organisation/departments", { method: "POST", body });
export const renamePlace = (id: string, name: string) => request<ItemResponse<OrgNodeDetail>>(`/admin/organisation/${id}`, { method: "PATCH", body: { name } });
export const closePlace = (id: string) => request<ItemResponse<OrgNodeDetail>>(`/admin/organisation/${id}/close`, { method: "POST" });
export const openPlace = (id: string) => request<ItemResponse<OrgNodeDetail>>(`/admin/organisation/${id}/open`, { method: "POST" });

export const getRuleBook = (options?: ApiOptions) => request<ItemResponse<RuleBook>>("/admin/rule-book", {}, options);
export const addRule = (body: RuleInput) => request<ItemResponse<RuleBook>>("/approval-rules", { method: "POST", body });
export const changeRule = (id: string, body: RuleInput) => request<ItemResponse<RuleBook>>(`/approval-rules/${id}`, { method: "PUT", body });
export const removeRule = (id: string) => request<ItemResponse<RuleBook>>(`/approval-rules/${id}`, { method: "DELETE" });
export const testRule = (body: ApprovalPreviewInput) => request<ItemResponse<ApprovalPreview>>("/approval-rules/preview", { method: "POST", body });

export const getSystemSettings = (options?: ApiOptions) => request<ItemResponse<Settings["system"]>>("/settings/system", {}, options);
export const saveSystemSettings = (body: SystemSettingsInput) => request<ItemResponse<Settings["system"]>>("/settings/system", { method: "PATCH", body });
export const listAudit = (query: AuditQuery, options?: ApiOptions) => request<ListResponse<AuditEntry>>("/audit-log", { query }, options);
