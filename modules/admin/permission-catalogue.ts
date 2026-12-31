import type { Permission } from "@/lib/permissions";

/** The five actions an admin can tick for each menu, then the few that only one module has. */
export type PermissionAction = "view" | "create" | "edit" | "delete" | "approve" | "extra";
export const MAIN_ACTIONS: readonly Exclude<PermissionAction, "extra">[] = ["view", "create", "edit", "delete", "approve"];
export const ACTION_NAMES: Record<PermissionAction, string> = { view: "View", create: "Create", edit: "Edit", delete: "Delete", approve: "Approve", extra: "Extra" };

export type PermissionInfo = {
  id: Permission;
  action: PermissionAction;
  /** The name on its own, for example "Approve leave". */
  name: string;
  /** What it lets a person do, in one sentence. */
  explanation: string;
  /** Giving it to somebody needs a second Super Admin (docs/DECISIONS.md). */
  sensitive?: boolean;
};
/** One menu of the suite. In Laravel it is one group of routes. */
export type PermissionMenu = {
  id: string;
  module: string;
  name: string;
  /** Changing something here makes no sense without seeing it, so View is ticked along. */
  needsView?: true;
  permissions: PermissionInfo[];
};

const item = (id: Permission, action: PermissionAction, name: string, explanation: string, sensitive = false): PermissionInfo => ({ id, action, name, explanation, sensitive });

export const PERMISSION_MENUS: readonly PermissionMenu[] = [
  {
    id: "staff", module: "Staff", name: "Staff records", needsView: true,
    permissions: [
      item("staff.view", "view", "View staff", "See the staff directory and work details."),
      item("staff.create", "create", "Add staff", "Add a new staff record."),
      item("staff.edit", "edit", "Change staff records", "Record transfers, promotions, documents and the end of employment."),
      item("staff.delete", "delete", "Delete staff drafts", "Throw away a new staff record that was never saved. A saved record is never deleted."),
      item("staff.sensitive.view", "extra", "See bank and medical details", "Show bank, tax and pension numbers, and open medical certificates.", true),
    ],
  },
  {
    id: "leave", module: "Leave", name: "Leave requests",
    permissions: [
      item("leave.view", "view", "View leave", "See other people's leave and the leave reports. Everyone can see their own."),
      item("leave.create", "create", "Request leave", "Ask for leave and plan the year."),
      item("leave.edit", "edit", "Change leave requests", "Change their own request when it is returned, and send it again."),
      item("leave.delete", "delete", "Delete leave drafts", "Throw away a request that was never sent. A sent one is cancelled instead."),
      item("leave.approve", "approve", "Approve leave", "Decide leave requests that reach them, confirm returns and call people back."),
    ],
  },
  {
    id: "leave-settings", module: "Leave", name: "Leave settings", needsView: true,
    permissions: [
      item("leave.settings.view", "view", "View leave settings", "See leave types, yearly days, holidays and working weeks."),
      item("leave.settings.edit", "edit", "Change leave settings", "Change leave types, yearly days, holidays and working weeks."),
    ],
  },
  {
    id: "appraisals", module: "Appraisals", name: "Appraisals",
    permissions: [
      item("appraisal.view", "view", "View appraisals", "See other people's appraisals and the appraisal reports."),
      item("appraisal.own", "extra", "Take part in their own appraisal", "Set goals, review themselves and respond."),
      item("appraisal.review", "extra", "Review staff", "Rate the people they manage and hold the meeting."),
    ],
  },
  {
    id: "appraisal-settings", module: "Appraisals", name: "KPI library and cycles", needsView: true,
    permissions: [
      item("appraisal.settings.view", "view", "View the KPI library", "See KPIs, role templates, competencies and scoring."),
      item("appraisal.settings.edit", "edit", "Change the KPI library and cycles", "Change KPIs and scoring, open and close cycles, and adjust final scores."),
    ],
  },
  {
    id: "requisitions", module: "Requisitions", name: "Requisitions",
    permissions: [
      item("requisition.view", "view", "View requisitions", "See other people's requisitions and the reports. Everyone can see their own."),
      item("requisition.create", "create", "Raise requisitions", "Ask for goods, services or a cash advance."),
      item("requisition.edit", "edit", "Change requisitions", "Change their own requisition when it is returned, and send it again."),
      item("requisition.delete", "delete", "Delete requisition drafts", "Throw away a requisition that was never sent. A sent one is cancelled instead."),
      item("requisition.approve", "approve", "Approve requisitions", "Decide requisitions that reach them."),
      item("requisition.fulfil", "extra", "Record what was supplied", "Mark items as supplied. Never for their own requisition."),
      item("requisition.advances.manage", "extra", "Pay and check cash advances", "Mark an advance as paid and check its receipts. Never for their own."),
    ],
  },
  {
    id: "spending-limits", module: "Requisitions", name: "Spending limits", needsView: true,
    permissions: [
      item("requisition.limits.view", "view", "View spending limits", "See what each unit can spend."),
      item("requisition.limits.create", "create", "Add spending limits", "Set a limit for a new budget line."),
      item("requisition.limits.edit", "edit", "Change spending limits", "Raise or lower a limit."),
    ],
  },
  {
    id: "vouchers", module: "Guest vouchers", name: "Guest vouchers",
    permissions: [
      item("voucher.view", "view", "View guest vouchers", "See other people's vouchers and the reports."),
      item("voucher.create", "create", "Raise guest vouchers", "Ask for a voucher for a department."),
      item("voucher.edit", "edit", "Change guest vouchers", "Change their own voucher when it is returned or approved."),
      item("voucher.delete", "delete", "Delete voucher drafts", "Throw away a voucher that was never sent. A sent one is cancelled instead."),
      item("voucher.approve", "approve", "Sign guest vouchers", "Sign vouchers that reach them."),
      item("voucher.charge", "extra", "Work at the front desk", "Confirm rooms, check guests in and out, and add charges."),
      item("voucher.settle", "extra", "Settle bills", "Record that a guest house bill is paid."),
    ],
  },
  {
    id: "voucher-prices", module: "Guest vouchers", name: "Guest house prices",
    permissions: [
      item("voucher.price.view", "view", "View price history", "See old prices and who changed them."),
      item("voucher.price.create", "create", "Add priced items", "Add a room, hall, meal or service."),
      item("voucher.price.edit", "edit", "Change prices", "Change a price, rename an item or switch it off."),
    ],
  },
  {
    id: "files", module: "Files", name: "Files", needsView: true,
    permissions: [
      item("file.view", "view", "Open files", "Open their own files, those shared with them and those of their unit."),
      item("file.create", "create", "Add files and folders", "Upload files and make folders where they may."),
      item("file.edit", "edit", "Change files", "Add versions, rename, move, tag and check out files they may edit."),
      item("file.delete", "delete", "Delete files", "Move files they manage to the recycle bin."),
      item("file.share", "extra", "Share files", "Share files they manage with people, roles, departments and units."),
      item("file.space.manage", "extra", "Manage a unit's files", "Change, share or delete any file in the shared space."),
      item("file.oversee", "extra", "Open private files", "Open anybody's private files to read them. Every opening is logged.", true),
      item("file.report.view", "extra", "View file reports", "See storage used, files shared outside BIG and the most used files."),
    ],
  },
  {
    id: "deputies", module: "Approvals", name: "Deputies",
    permissions: [item("delegation.manage", "extra", "Assign deputies", "Choose who approves while an approver is away, and end it.")],
  },
  {
    id: "organisation", module: "Admin", name: "Organisation", needsView: true,
    permissions: [
      item("admin.organisation.view", "view", "View the organisation", "See every unit, office and department."),
      item("admin.organisation.create", "create", "Add units and departments", "Add a unit from a template, or a department.", true),
      item("admin.organisation.edit", "edit", "Change units and departments", "Rename, or close, a unit or department.", true),
    ],
  },
  {
    id: "users", module: "Admin", name: "Users", needsView: true,
    permissions: [
      item("admin.users.view", "view", "View accounts", "See accounts, their roles and what each person can do."),
      item("admin.users.create", "create", "Invite people", "Create an account for somebody outside BIG's staff.", true),
      item("admin.users.edit", "edit", "Change accounts and give roles", "Block accounts, and give or end roles.", true),
    ],
  },
  {
    id: "roles", module: "Admin", name: "Roles", needsView: true,
    permissions: [
      item("admin.roles.view", "view", "View roles", "See every role and what it allows."),
      item("admin.roles.create", "create", "Add roles", "Make a role, or copy one.", true),
      item("admin.roles.edit", "edit", "Change roles", "Change what a role allows, or retire it.", true),
      item("admin.roles.delete", "delete", "Delete unused roles", "Delete a role that nobody has ever held.", true),
      item("admin.roles.approve", "approve", "Approve sensitive access", "Decide changes that give sensitive access. Never their own.", true),
    ],
  },
  {
    id: "access-reviews", module: "Admin", name: "Access reviews", needsView: true,
    permissions: [
      item("admin.reviews.view", "view", "View access reviews", "See whose access has been checked."),
      item("admin.reviews.edit", "edit", "Do access reviews", "Confirm every 3 months that people still need their access.", true),
    ],
  },
  {
    id: "approval-rules", module: "Admin", name: "Approval rules", needsView: true,
    permissions: [
      item("approval_rules.view", "view", "View approval rules", "See who approves what, and test a request."),
      item("approval_rules.create", "create", "Add approval rules", "Add a rule.", true),
      item("approval_rules.edit", "edit", "Change approval rules", "Change a rule. Requests already sent keep the old one.", true),
      item("approval_rules.delete", "delete", "Switch off approval rules", "Stop using a rule for new requests.", true),
    ],
  },
  {
    id: "system", module: "Admin", name: "System settings", needsView: true,
    permissions: [
      item("system.settings.view", "view", "View system settings", "See storage limits, sign-out time and notification events."),
      item("system.settings.edit", "edit", "Change system settings", "Change storage limits, sign-out time and notification events.", true),
    ],
  },
  {
    id: "audit", module: "Admin", name: "Audit log",
    permissions: [item("audit.view", "view", "View the audit log", "See and export who did what, and when. Nobody can change the log.")],
  },
];

export const ALL_PERMISSIONS: readonly (PermissionInfo & { menu: PermissionMenu })[] = PERMISSION_MENUS.flatMap((menu) => menu.permissions.map((permission) => ({ ...permission, menu })));
const byId = new Map(ALL_PERMISSIONS.map((permission) => [permission.id, permission]));
export const permissionInfo = (id: Permission) => byId.get(id)!;
export const isSensitive = (id: Permission) => Boolean(byId.get(id)?.sensitive);

/** Adds the View permission that a ticked action needs, and keeps the order of the list. */
export function withViews(permissions: readonly Permission[]): Permission[] {
  const all = new Set<Permission>(permissions);
  for (const menu of PERMISSION_MENUS) {
    const view = menu.permissions.find(({ action }) => action === "view");
    if (menu.needsView && view && menu.permissions.some(({ id, action }) => action !== "extra" && all.has(id))) all.add(view.id);
  }
  return ALL_PERMISSIONS.flatMap(({ id }) => (all.has(id) ? [id] : []));
}

/** Access that should not sit with one person. It can be given with a written reason. */
export type AccessConflict = { id: string; first: Permission; second: Permission; explanation: string };
export const ACCESS_CONFLICTS: readonly AccessConflict[] = [
  { id: "advance", first: "requisition.create", second: "requisition.advances.manage", explanation: "Can ask for a cash advance and also pay them out." },
  { id: "voucher", first: "voucher.create", second: "voucher.approve", explanation: "Can raise a guest voucher and also sign them." },
  { id: "bill", first: "voucher.charge", second: "voucher.settle", explanation: "Can add charges to a guest's bill and also settle it." },
  { id: "price", first: "voucher.price.edit", second: "voucher.settle", explanation: "Can change guest house prices and also settle the bills." },
  { id: "accounts-requisitions", first: "admin.users.edit", second: "requisition.approve", explanation: "Can give access and also approve spending." },
  { id: "accounts-advances", first: "admin.users.edit", second: "requisition.advances.manage", explanation: "Can give access and also pay cash advances." },
  { id: "audit-spending", first: "audit.view", second: "requisition.approve", explanation: "Can check the records and also approve the spending in them." },
];

type HeldRole = { id: string; permissions: readonly Permission[] };
/** Conflicts between two different roles of one person. What one role holds by itself was decided when the role was made. */
export function conflictsBetween(roles: readonly HeldRole[]): AccessConflict[] {
  return ACCESS_CONFLICTS.filter(({ first, second }) =>
    roles.some((role) => role.permissions.includes(first) && roles.some((other) => other.id !== role.id && other.permissions.includes(second))));
}
