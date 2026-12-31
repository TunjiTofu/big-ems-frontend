import type { AuditEntry, AuditModule } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { MODULE_NAMES } from "@/lib/mock/requests";
import { type MockStore, findPerson, toRef } from "@/lib/mock/store";

export type Change = { field: string; before: string | null; after: string | null };
/** What a handler gives when it knows more than the list below, such as the values before and after. */
export type AuditNote = { module: AuditModule; action: string; record: string | null; changes: Change[] };
export type MockAuditEntry = AuditNote & { id: string; at: string; personId: string | null; ip: string };

const LOCAL_ADDRESS = "192.0.2.10";

/** The log only grows. Nothing in BIG-EMS changes or removes an entry. */
export function addAudit(store: MockStore, personId: string | null, note: AuditNote, at = new Date().toISOString(), ip = LOCAL_ADDRESS) {
  store.audit.push({ id: `AU-${String(store.audit.length + 1).padStart(6, "0")}`, at, personId, ip, ...note });
}

/** Lists only the fields that are different. */
export const changesBetween = (fields: Record<string, [before: string | null, after: string | null]>): Change[] =>
  Object.entries(fields).flatMap(([field, [before, after]]) => (before === after ? [] : [{ field, before, after }]));

const ACTIONS: Record<string, [AuditModule, string]> = {
  "PUT /admin/notification-events": ["settings", "Notification events changed"],
  "POST /appraisal-cycles": ["appraisal", "Appraisal cycle opened"],
  "POST /appraisal-cycles/:id/close": ["appraisal", "Appraisal cycle closed"],
  "POST /appraisal-cycles/:id/release": ["appraisal", "Final scores released"],
  "POST /appraisal-library/competencies": ["appraisal", "Competency added"],
  "PUT /appraisal-library/competencies/:id": ["appraisal", "Competency changed"],
  "POST /appraisal-library/kpis": ["appraisal", "KPI added"],
  "PUT /appraisal-library/kpis/:id": ["appraisal", "KPI changed"],
  "PUT /appraisal-library/templates/:id": ["appraisal", "Role template changed"],
  "POST /appraisals/:id/appeal": ["appraisal", "Appeal sent"],
  "POST /appraisals/:id/appeal-decision": ["appraisal", "Appeal decided"],
  "PUT /appraisals/:id/calibration": ["appraisal", "Final score adjusted"],
  "POST /appraisals/:id/goals": ["appraisal", "Goals sent"],
  "POST /appraisals/:id/goals-decision": ["appraisal", "Goals decided"],
  "POST /appraisals/:id/manager-review": ["appraisal", "Manager review sent"],
  "POST /appraisals/:id/meeting": ["appraisal", "Appraisal meeting recorded"],
  "POST /appraisals/:id/response": ["appraisal", "Appraisal response sent"],
  "POST /appraisals/:id/second-review": ["appraisal", "Second review sent"],
  "POST /appraisals/:id/self-review": ["appraisal", "Self review sent"],
  "POST /delegations": ["access", "Deputy assigned"],
  "DELETE /delegations/:id": ["access", "Deputy ended"],
  "POST /leave/plan": ["leave", "Leave plan added"],
  "DELETE /leave/plan/:id": ["leave", "Leave plan removed"],
  "POST /leave/plan/:id/decision": ["leave", "Leave plan decided"],
  "POST /leave/requests": ["leave", "Leave request sent"],
  "PUT /leave/requests/:id": ["leave", "Leave request sent again"],
  "POST /leave/requests/:id/cancel": ["leave", "Leave request cancelled"],
  "POST /leave/requests/:id/recall": ["leave", "Person called back from leave"],
  "POST /leave/requests/:id/return": ["leave", "Return from leave recorded"],
  "POST /me/corrections": ["staff", "Correction asked for"],
  "PUT /me/notification-preferences": ["account", "Notification choices changed"],
  "POST /me/privacy-notice": ["account", "Privacy notice accepted"],
  "POST /requisitions": ["requisition", "Requisition sent"],
  "PUT /requisitions/:id": ["requisition", "Requisition sent again"],
  "POST /requisitions/:id/cancel": ["requisition", "Requisition cancelled"],
  "POST /requisitions/:id/release": ["requisition", "Cash advance paid"],
  "POST /requisitions/:id/retirement": ["requisition", "Cash advance accounted for"],
  "POST /requisitions/:id/retirement/decision": ["requisition", "Cash advance receipts checked"],
  "POST /requisitions/:id/start": ["requisition", "Requisition taken up"],
  "POST /requisitions/:id/supplies": ["requisition", "Items recorded as supplied"],
  "PATCH /settings/appraisal": ["settings", "Appraisal scoring changed"],
  "PATCH /settings/calendar": ["settings", "Working calendar changed"],
  "PATCH /settings/leave": ["settings", "Leave settings changed"],
  "POST /spending-limits": ["requisition", "Spending limit added"],
  "PATCH /spending-limits/:id": ["requisition", "Spending limit changed"],
  "POST /staff": ["staff", "Staff member added"],
  "POST /staff/:id/changes": ["staff", "Staff record changed"],
  "POST /staff/:id/documents": ["staff", "Document added"],
  "POST /staff/:id/exit": ["staff", "End of employment recorded"],
  "PUT /staff/:id/exit/tasks": ["staff", "Exit checklist changed"],
  "POST /staff/:id/pay/show": ["staff", "Bank and tax details shown"],
  "POST /voucher-prices": ["voucher", "Priced item added"],
  "PATCH /voucher-prices/:id": ["voucher", "Priced item changed"],
  "POST /voucher-prices/:id/changes": ["voucher", "Price changed"],
  "POST /vouchers": ["voucher", "Guest voucher sent"],
  "PUT /vouchers/:id": ["voucher", "Guest voucher changed"],
  "POST /vouchers/:id/cancel": ["voucher", "Guest voucher cancelled"],
  "POST /vouchers/:id/charges": ["voucher", "Charge added"],
  "POST /vouchers/:id/charges/:chargeId/remove": ["voucher", "Charge removed"],
  "POST /vouchers/:id/check-in": ["voucher", "Guests checked in"],
  "POST /vouchers/:id/check-out": ["voucher", "Guests checked out"],
  "POST /vouchers/:id/settlement": ["voucher", "Bill settled"],
  "POST /vouchers/:id/top-ups": ["voucher", "More money asked for"],
  "POST /files/folders": ["file", "Folder made"],
  "POST /files/uploads/:id/finish": ["file", "File uploaded"],
  "DELETE /files/:id": ["file", "File moved to the recycle bin"],
  "POST /files/:id/move": ["file", "File moved"],
  "POST /files/:id/restore": ["file", "File restored"],
  "POST /files/:id/check-out": ["file", "File checked out"],
  "POST /files/:id/release": ["file", "File released"],
  "POST /files/:id/versions/:versionId/restore": ["file", "Version restored"],
  "POST /files/:id/shares": ["file", "File shared"],
  "DELETE /files/:id/shares/:shareId": ["file", "Sharing stopped"],
  "POST /files/:id/outside-links": ["file", "Outside link made"],
  "DELETE /files/:id/outside-links/:linkId": ["file", "Outside link removed"],
};
const DECISIONS = { approve: "approved", return: "returned", decline: "declined" } as const;

const read = (value: unknown, key: string) => (value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined);
/** An entry for a change that its handler did not describe. Null for what nobody needs to look up, such as drafts. */
export function noteFor(store: MockStore, key: string, params: Record<string, string>, body: unknown, answer: unknown): AuditNote | null {
  const data = read(answer, "data");
  if (key === "POST /approvals/:id/decision") {
    const request = store.requests.find((item) => item.id === params.id);
    const action = read(body, "action") as keyof typeof DECISIONS;
    if (!request) return null;
    const comment = read(body, "comment");
    return { module: request.module, action: `${MODULE_NAMES[request.module]} ${DECISIONS[action] ?? "decided"}`, record: request.id, changes: typeof comment === "string" && comment ? [{ field: "Comment", before: null, after: comment }] : [] };
  }
  const action = ACTIONS[key];
  if (!action) return null;
  const id = String(read(data, "id") ?? read(data, "requestId") ?? params.id ?? "") || null;
  const name = id && (findPerson(store, id)?.name ?? store.files.find((item) => item.id === id)?.name);
  return { module: action[0], action: action[1], record: name && id?.startsWith("FL-") ? `${id} ${name}` : (name || id), changes: [] };
}

export const toAuditEntry = (store: MockStore, { personId, ...entry }: MockAuditEntry): AuditEntry => ({ ...entry, person: toRef(store, personId) });

/** The log from before today, made from the sample requests. */
export function seedAudit(store: MockStore, now: Date): MockAuditEntry[] {
  type Seed = AuditNote & { at: string; personId: string | null };
  const seeds: Seed[] = [];
  for (const request of store.requests) {
    const name = MODULE_NAMES[request.module];
    seeds.push({ at: request.submittedAt, personId: request.requesterId, module: request.module, action: `${name} sent`, record: request.id, changes: request.amount ? [{ field: "Amount", before: null, after: formatMoney(request.amount) }] : [] });
    for (const step of [...request.earlierSteps, ...request.steps]) {
      if (!step.actedAt || !step.actedById || step.state === "current" || step.state === "waiting" || step.state === "skipped") continue;
      seeds.push({ at: step.actedAt, personId: step.actedById, module: request.module, action: `${name} ${step.state}`, record: request.id, changes: step.comment ? [{ field: "Comment", before: null, after: step.comment }] : [] });
    }
  }
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const by = (personId: string, hours: number, note: AuditNote) => seeds.push({ ...note, personId, at: ago(hours) });
  by("demo-admin", 700, { module: "settings", action: "System settings changed", record: null, changes: [{ field: "Sign out after", before: "60 minutes", after: "30 minutes" }] });
  by("demo-guest-house-manager", 520, { module: "voucher", action: "Price changed", record: "Sample room rate", changes: [{ field: "Price", before: formatMoney(18_000_00), after: formatMoney(20_000_00) }] });
  by("demo-admin", 410, { module: "access", action: "Role given", record: findPerson(store, "demo-finance")!.name, changes: [{ field: "Role", before: null, after: "Group Finance, Babcock Investment Group" }] });
  by("demo-hr", 65, { module: "staff", action: "Bank and tax details shown", record: findPerson(store, "demo-staff")!.name, changes: [] });
  by("demo-auditor", 30, { module: "file", action: "Private file opened", record: "FL-0003 Shelf plan draft.xlsx", changes: [{ field: "Owner", before: null, after: findPerson(store, "demo-staff")!.name }] });
  for (const [index, id] of ["demo-admin", "demo-hr", "demo-supervisor", "demo-finance"].entries()) by(id, 3 + index * 7, { module: "account", action: "Signed in", record: null, changes: [] });
  return seeds
    .filter(({ at }) => at <= now.toISOString())
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((seed, index) => ({ ...seed, id: `AU-${String(index + 1).padStart(6, "0")}`, ip: `192.0.2.${10 + (seed.personId?.length ?? 0) % 40}` }));
}
export const auditDay = ({ at }: MockAuditEntry) => todayInLagos(new Date(at));
