import { queryOptions } from "@tanstack/react-query";
import {
  type AppraisalReportQuery, type TeamAppraisalQuery, getAppraisal, getAppraisalLibrary, getAppraisalSettings, getCalibration, getOpeningInfo, listAppraisalCycles, listMyAppraisals,
  listOverdueAppraisals, listStaffAppraisals, listTeamAppraisals, reportCompletion, reportKpis, reportSpread, reportTraining,
} from "@/lib/api/appraisals";
import { type InboxQuery, getApproval, listInbox, listMyRequests } from "@/lib/api/approvals";
import type { ApiOptions } from "@/lib/api/client";
import { getDraft } from "@/lib/api/drafts";
import {
  type LeaveQuery, getCalendarSettings, getLeaveCalendar, getLeaveForm, getLeavePlan, getLeaveSettings, listAway, listLeaveLiability, listLeaveRequests, listLeaveTaken, listMyLeaveBalances, listTeamBalances,
} from "@/lib/api/leave";
import {
  type AdvanceQuery, type RequisitionQuery, getRequisitionForm, listAdvances, listRequisitionDrafts, listRequisitions, listSpendingLimits, reportApprovalTime, reportOpenRequisitions, reportSpend,
} from "@/lib/api/requisitions";
import { type StaffQuery, getExitInfo, getStaffForm, getStaffLeave, getStaffMember, listStaff } from "@/lib/api/staff";
import { getFile, getFileReports, listDeletedFiles, listFilePeople, listFileSpaces, listFiles } from "@/lib/api/files";
import { getAccessReviews, getAccount, getOrganisation, getRole, getRuleBook, getSystemSettings, listAccessChanges, listAccounts, listAudit, listRoles, listUnitTemplates } from "@/lib/api/admin";
import { getNotificationSettings, listNotices, listNotifications } from "@/lib/api/notifications";
import { listOrgNodes } from "@/lib/api/organisation";
import { getNotificationPreferences, listCorrections, listDelegations, listMyDelegations } from "@/lib/api/profile";
import {
  type SettlementQuery, type VoucherQuery, getFrontDesk, getSettlementSummary, getVoucherForm, listSettlement, listVoucherPrices, listVouchers, reportComparison, reportOwed, reportPriceChanges, reportVoucherSpend, reportWaiting,
} from "@/lib/api/vouchers";
import { type CalendarDate, addDays, isoWeekday } from "@/lib/dates";
import type { AccessReviewTab, AccountState, ApprovalModule, AuditQuery, FileQuery, InboxTab } from "@/lib/api/types";

/**
 * Cache keys beside their requests, so that a page can load on the server what its screen then
 * reads from the cache. `api` is given on the server only.
 */
export const queries = {
  inbox: (query: InboxQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["approvals", "inbox", query], queryFn: ({ signal }) => listInbox(query, { signal, ...api }) }),
  approval: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["approvals", "one", id], queryFn: ({ signal }) => getApproval(id, { signal, ...api }) }),
  myRequests: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["approvals", "mine"], queryFn: ({ signal }) => listMyRequests({ perPage: 5 }, { signal, ...api }) }),
  notices: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["notices"], queryFn: ({ signal }) => listNotices({ perPage: 3 }, { signal, ...api }) }),
  notifications: (page: number, api?: ApiOptions) =>
    queryOptions({ queryKey: ["notifications", page], queryFn: ({ signal }) => listNotifications({ page }, { signal, ...api }) }),
  notificationPreferences: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["notification-preferences"], queryFn: ({ signal }) => getNotificationPreferences({ signal, ...api }) }),
  notificationSettings: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["notification-settings"], queryFn: ({ signal }) => getNotificationSettings({ signal, ...api }) }),
  delegations: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["delegations", "all"], queryFn: ({ signal }) => listDelegations({ signal, ...api }) }),
  myDelegations: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["delegations", "mine"], queryFn: ({ signal }) => listMyDelegations({ signal, ...api }) }),
  corrections: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["corrections"], queryFn: ({ signal }) => listCorrections({ signal, ...api }) }),
  orgNodes: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["org-nodes"], staleTime: 10 * 60_000, queryFn: ({ signal }) => listOrgNodes({ signal, ...api }) }),
  leaveBalances: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "balances"], queryFn: ({ signal }) => listMyLeaveBalances({ signal, ...api }) }),
  leaveForm: (requestId?: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "form", requestId ?? null], queryFn: ({ signal }) => getLeaveForm(requestId, { signal, ...api }) }),
  leaveRequests: (query: LeaveQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "requests", query], queryFn: ({ signal }) => listLeaveRequests(query, { signal, ...api }) }),
  leaveCalendar: (month: string, orgNodeId: string | undefined, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "calendar", month, orgNodeId ?? null], queryFn: ({ signal }) => getLeaveCalendar({ month, orgNodeId }, { signal, ...api }) }),
  leavePlan: (year: number, orgNodeId: string | undefined, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "plan", year, orgNodeId ?? null], queryFn: ({ signal }) => getLeavePlan({ year, orgNodeId }, { signal, ...api }) }),
  teamBalances: (query: { orgNodeId?: string; noLeave?: true; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "team-balances", query], queryFn: ({ signal }) => listTeamBalances(query, { signal, ...api }) }),
  leaveTaken: (query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "taken", query], queryFn: ({ signal }) => listLeaveTaken(query, { signal, ...api }) }),
  leaveLiability: (query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "liability", query], queryFn: ({ signal }) => listLeaveLiability(query, { signal, ...api }) }),
  upcomingAway: (query: { from: CalendarDate; to: CalendarDate; orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["leave", "away", query], queryFn: ({ signal }) => listAway(query, { signal, ...api }) }),
  leaveSettings: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["settings", "leave"], queryFn: ({ signal }) => getLeaveSettings({ signal, ...api }) }),
  calendarSettings: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["settings", "calendar"], queryFn: ({ signal }) => getCalendarSettings({ signal, ...api }) }),
  staff: (query: StaffQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["staff", "list", query], queryFn: ({ signal }) => listStaff(query, { signal, ...api }) }),
  staffMember: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["staff", "one", id], queryFn: ({ signal }) => getStaffMember(id, { signal, ...api }) }),
  staffLeave: (id: string, page: number, api?: ApiOptions) =>
    queryOptions({ queryKey: ["staff", "leave", id, page], queryFn: ({ signal }) => getStaffLeave(id, { page }, { signal, ...api }) }),
  staffForm: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["staff", "form"], queryFn: ({ signal }) => getStaffForm({ signal, ...api }) }),
  exitInfo: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["staff", "exit", id], queryFn: ({ signal }) => getExitInfo(id, { signal, ...api }) }),
  /** Read once, when the form opens. After that the form holds the newest values. */
  draft: (form: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["draft", form], queryFn: ({ signal }) => getDraft(form, { signal, ...api }) }),
  /** Monday to Sunday of the week that holds `today`. */
  awayThisWeek: (today: CalendarDate, orgNodeId: string | null, api?: ApiOptions) => {
    const from = addDays(today, 1 - isoWeekday(today));
    const query = { from, to: addDays(from, 6), orgNodeId: orgNodeId ?? undefined, perPage: 5 };
    return queryOptions({ queryKey: ["leave", "away", query], queryFn: ({ signal }) => listAway(query, { signal, ...api }) });
  },
  myAppraisals: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "mine"], queryFn: ({ signal }) => listMyAppraisals({ signal, ...api }) }),
  appraisal: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "one", id], queryFn: ({ signal }) => getAppraisal(id, { signal, ...api }) }),
  staffAppraisals: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "staff", id], queryFn: ({ signal }) => listStaffAppraisals(id, { signal, ...api }) }),
  teamAppraisals: (query: TeamAppraisalQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "team", query], queryFn: ({ signal }) => listTeamAppraisals(query, { signal, ...api }) }),
  appraisalCycles: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "cycles"], queryFn: ({ signal }) => listAppraisalCycles({ signal, ...api }) }),
  cycleOpening: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "opening"], queryFn: ({ signal }) => getOpeningInfo({ signal, ...api }) }),
  calibration: (id: string, query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "calibration", id, query], queryFn: ({ signal }) => getCalibration(id, query, { signal, ...api }) }),
  appraisalCompletion: (query: AppraisalReportQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "report", "completion", query], queryFn: ({ signal }) => reportCompletion(query, { signal, ...api }) }),
  appraisalSpread: (query: AppraisalReportQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "report", "spread", query], queryFn: ({ signal }) => reportSpread(query, { signal, ...api }) }),
  kpiAchievement: (query: AppraisalReportQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "report", "kpis", query], queryFn: ({ signal }) => reportKpis(query, { signal, ...api }) }),
  trainingNeeds: (query: AppraisalReportQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "report", "training", query], queryFn: ({ signal }) => reportTraining(query, { signal, ...api }) }),
  appraisalLibrary: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["appraisals", "library"], queryFn: ({ signal }) => getAppraisalLibrary({ signal, ...api }) }),
  appraisalSettings: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["settings", "appraisal"], queryFn: ({ signal }) => getAppraisalSettings({ signal, ...api }) }),
  overdueAppraisals: (orgNodeId: string | null, api?: ApiOptions) => {
    const query = { orgNodeId: orgNodeId ?? undefined, perPage: 3 };
    return queryOptions({ queryKey: ["appraisals", "overdue", query], queryFn: ({ signal }) => listOverdueAppraisals(query, { signal, ...api }) });
  },
  requisitionForm: (requestId?: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "form", requestId ?? null], queryFn: ({ signal }) => getRequisitionForm(requestId, { signal, ...api }) }),
  requisitionDrafts: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "drafts"], queryFn: ({ signal }) => listRequisitionDrafts({ signal, ...api }) }),
  requisitions: (query: RequisitionQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "list", query], queryFn: ({ signal }) => listRequisitions(query, { signal, ...api }) }),
  advances: (query: AdvanceQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "advances", query], queryFn: ({ signal }) => listAdvances(query, { signal, ...api }) }),
  openRequisitions: (query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "report", "open", query], queryFn: ({ signal }) => reportOpenRequisitions(query, { signal, ...api }) }),
  approvalTime: (query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "report", "approval-time", query], queryFn: ({ signal }) => reportApprovalTime(query, { signal, ...api }) }),
  requisitionSpend: (query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "report", "spend", query], queryFn: ({ signal }) => reportSpend(query, { signal, ...api }) }),
  spendingLimits: (query: { orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["requisitions", "limits", query], queryFn: ({ signal }) => listSpendingLimits(query, { signal, ...api }) }),
  settlement: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "settlement-summary"], queryFn: ({ signal }) => getSettlementSummary({ signal, ...api }) }),
  voucherForm: (requestId?: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "form", requestId ?? null], queryFn: ({ signal }) => getVoucherForm(requestId, { signal, ...api }) }),
  vouchers: (query: VoucherQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "list", query], queryFn: ({ signal }) => listVouchers(query, { signal, ...api }) }),
  frontDesk: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "front-desk"], queryFn: ({ signal }) => getFrontDesk({ signal, ...api }) }),
  settlementList: (query: SettlementQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "settlement", query], queryFn: ({ signal }) => listSettlement(query, { signal, ...api }) }),
  fileSpaces: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["files", "spaces"], queryFn: ({ signal }) => listFileSpaces({ signal, ...api }) }),
  files: (query: FileQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["files", "list", query], queryFn: ({ signal }) => listFiles(query, { signal, ...api }) }),
  file: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["files", "one", id], queryFn: ({ signal }) => getFile(id, { signal, ...api }) }),
  deletedFiles: (page: number, api?: ApiOptions) =>
    queryOptions({ queryKey: ["files", "bin", page], queryFn: ({ signal }) => listDeletedFiles({ page }, { signal, ...api }) }),
  filePeople: (query: { search?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["files", "people", query], queryFn: ({ signal }) => listFilePeople(query, { signal, ...api }) }),
  fileReports: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["files", "reports"], queryFn: ({ signal }) => getFileReports({ signal, ...api }) }),
  accounts: (query: { search?: string; state?: AccountState; role?: string; orgNodeId?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "accounts", query], queryFn: ({ signal }) => listAccounts(query, { signal, ...api }) }),
  account: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "account", id], queryFn: ({ signal }) => getAccount(id, { signal, ...api }) }),
  roles: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "roles"], queryFn: ({ signal }) => listRoles({ signal, ...api }) }),
  role: (id: string, api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "role", id], queryFn: ({ signal }) => getRole(id, { signal, ...api }) }),
  accessChanges: (query: { tab?: "waiting" | "decided"; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "access-changes", query], queryFn: ({ signal }) => listAccessChanges(query, { signal, ...api }) }),
  accessReviews: (query: { tab?: AccessReviewTab; search?: string; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "access-reviews", query], queryFn: ({ signal }) => getAccessReviews(query, { signal, ...api }) }),
  organisation: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "organisation"], queryFn: ({ signal }) => getOrganisation({ signal, ...api }) }),
  unitTemplates: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "unit-templates"], queryFn: ({ signal }) => listUnitTemplates({ signal, ...api }) }),
  ruleBook: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "rules"], queryFn: ({ signal }) => getRuleBook({ signal, ...api }) }),
  systemSettings: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["settings", "system"], queryFn: ({ signal }) => getSystemSettings({ signal, ...api }) }),
  audit: (query: AuditQuery, api?: ApiOptions) =>
    queryOptions({ queryKey: ["admin", "audit", query], queryFn: ({ signal }) => listAudit(query, { signal, ...api }) }),
  voucherPrices: (api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "prices"], queryFn: ({ signal }) => listVoucherPrices({ signal, ...api }) }),
  voucherSpend: (query: { by: "department" | "guest" | "month"; page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "report", "spend", query], queryFn: ({ signal }) => reportVoucherSpend(query, { signal, ...api }) }),
  voucherComparison: (query: { page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "report", "comparison", query], queryFn: ({ signal }) => reportComparison(query, { signal, ...api }) }),
  voucherWaiting: (query: { page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "report", "waiting", query], queryFn: ({ signal }) => reportWaiting(query, { signal, ...api }) }),
  voucherOwed: (query: { page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "report", "owed", query], queryFn: ({ signal }) => reportOwed(query, { signal, ...api }) }),
  voucherPriceChanges: (query: { page?: number }, api?: ApiOptions) =>
    queryOptions({ queryKey: ["vouchers", "report", "prices", query], queryFn: ({ signal }) => reportPriceChanges(query, { signal, ...api }) }),
};

/** `?unit=all` overrides the unit switcher. */
export function readUnit(params: URLSearchParams, unitId: string | null): string | undefined {
  const unit = params.get("unit") ?? unitId;
  return unit && unit !== "all" ? unit : undefined;
}
export function readPage(params: URLSearchParams): number {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

const TABS: InboxTab[] = ["waiting", "done", "delegated"];
const TYPES: ApprovalModule[] = ["leave", "requisition", "voucher"];
export const AGES = [1, 2, 7] as const;

/** Reads the inbox's address: `?tab=done&type=leave&unit=bookshop&age=2&page=2`. `unit=all` overrides the unit switcher. */
export function readInboxAddress(params: URLSearchParams, unitId: string | null): InboxQuery {
  return {
    tab: TABS.find((tab) => tab === params.get("tab")) ?? "waiting",
    module: TYPES.find((type) => type === params.get("type")),
    orgNodeId: readUnit(params, unitId),
    olderThanDays: AGES.find((age) => String(age) === params.get("age")),
    page: readPage(params),
  };
}
