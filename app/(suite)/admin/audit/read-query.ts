import type { AuditModule, AuditQuery } from "@/lib/api/types";
import { isCalendarDate } from "@/lib/dates";

export const AUDIT_MODULES: Record<AuditModule, string> = {
  account: "Accounts and signing in", access: "Roles and access", staff: "Staff", leave: "Leave", appraisal: "Appraisals", requisition: "Requisitions", voucher: "Guest vouchers", file: "Files", organisation: "Organisation", approval_rule: "Approval rules", settings: "Settings",
};
/** The person and the words searched for stay out of the address. */
export function readAuditQuery(params: URLSearchParams): AuditQuery {
  const area = params.get("module");
  const date = (name: string) => { const value = params.get(name); return value && isCalendarDate(value) ? value : undefined; };
  const page = Number(params.get("page"));
  return { module: area && Object.hasOwn(AUDIT_MODULES, area) ? (area as AuditModule) : undefined, from: date("from"), to: date("to"), page: Number.isInteger(page) && page > 1 ? page : undefined };
}
