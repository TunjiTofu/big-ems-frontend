import type { Permission } from "@/lib/permissions";

/** Roles are data: admins can edit or copy them. Screens never read these ids. */
export type MockRole = {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
  /** A retired role gives nothing and cannot be given to anybody. Its history stays. */
  retired: boolean;
  /** Set once somebody has held it. After that it can only be retired. */
  wasHeld: boolean;
};
type Seed = Pick<MockRole, "id" | "name" | "permissions">;

const DESCRIPTIONS: Record<string, string> = {
  staff: "Everybody who works for BIG. For their own records only.",
  supervisor: "Leads a department or outlet, and approves first.",
  unit_manager: "Runs a unit and approves its leave and requisitions.",
  guest_house_manager: "Runs the front desk of the guest house and sets its prices.",
  group_hr: "Keeps staff records, leave policy and appraisals for the whole group.",
  group_finance: "Approves spending, pays cash advances and settles guest house bills.",
  group_md: "Gives the final approval above the set limits.",
  central_store_officer: "Approves raw materials and records what was supplied.",
  internal_auditor: "Reads every record and the audit log. Changes nothing.",
  voucher_requester: "Raises guest vouchers for a department.",
  head_of_department: "Signs guest vouchers for a department.",
  dean: "Signs guest vouchers for a school.",
  director_external_affairs: "Signs guest vouchers for the university.",
  president_vice_chancellor: "Gives the last signature on guest vouchers.",
  super_admin: "BIG ICT. Looks after accounts, access, approval rules and settings.",
};

const VIEW_EVERYTHING: Permission[] = [
  "staff.view",
  "leave.view",
  "leave.settings.view",
  "appraisal.view",
  "appraisal.settings.view",
  "requisition.view",
  "requisition.limits.view",
  "voucher.view",
  "voucher.price.view",
];

const ROLES = (): Seed[] => [
  {
    id: "staff",
    name: "Staff",
    permissions: [
      "leave.create", "leave.edit", "leave.delete", "appraisal.own", "requisition.create", "requisition.edit", "requisition.delete",
      "file.view", "file.create", "file.edit", "file.delete", "file.share",
    ],
  },
  {
    id: "supervisor",
    name: "Supervisor",
    permissions: ["staff.view", "leave.view", "leave.approve", "appraisal.review"],
  },
  {
    id: "unit_manager",
    name: "Unit Manager",
    permissions: [
      "staff.view",
      "leave.view",
      "leave.approve",
      "appraisal.view",
      "appraisal.review",
      "requisition.view",
      "requisition.approve",
      "requisition.fulfil",
      "file.space.manage",
    ],
  },
  {
    id: "guest_house_manager",
    name: "Guest House Manager",
    permissions: ["voucher.view", "voucher.charge", "voucher.price.view", "voucher.price.create", "voucher.price.edit"],
  },
  {
    id: "group_hr",
    name: "Group HR",
    permissions: [
      "staff.view",
      "staff.create",
      "staff.edit",
      "staff.delete",
      "staff.sensitive.view",
      "leave.view",
      "leave.approve",
      "leave.settings.view",
      "leave.settings.edit",
      "appraisal.view",
      "appraisal.review",
      "appraisal.settings.view",
      "appraisal.settings.edit",
      "delegation.manage",
    ],
  },
  {
    id: "group_finance",
    name: "Group Finance",
    permissions: [
      "requisition.view",
      "requisition.approve",
      "requisition.advances.manage",
      "requisition.limits.view",
      "requisition.limits.create",
      "requisition.limits.edit",
      "voucher.view",
      "voucher.settle",
      "voucher.price.view",
    ],
  },
  {
    id: "group_md",
    name: "Group MD",
    permissions: [
      "staff.view",
      "leave.view",
      "leave.approve",
      "appraisal.view",
      // The line manager of the Unit Managers and the Group office.
      "appraisal.review",
      "requisition.view",
      "requisition.approve",
      "requisition.limits.view",
      "voucher.view",
      "delegation.manage",
    ],
  },
  {
    // Approves Block industry raw materials and records what was supplied. There are no store screens in this release.
    id: "central_store_officer",
    name: "Central Store Officer",
    permissions: ["requisition.approve", "requisition.view", "requisition.fulfil"],
  },
  {
    id: "internal_auditor",
    name: "Internal Auditor",
    permissions: [
      ...VIEW_EVERYTHING,
      "approval_rules.view",
      "system.settings.view",
      "admin.organisation.view",
      "admin.users.view",
      "admin.roles.view",
      "admin.reviews.view",
      "file.oversee",
      "file.report.view",
      "audit.view",
    ],
  },
  {
    id: "voucher_requester",
    name: "Voucher requester",
    permissions: ["voucher.create", "voucher.edit", "voucher.delete", "voucher.view"],
  },
  { id: "head_of_department", name: "Head of Department", permissions: ["voucher.approve"] },
  { id: "dean", name: "Dean", permissions: ["voucher.approve"] },
  {
    id: "director_external_affairs",
    name: "Director External Affairs, Logistics & Protocol",
    permissions: ["voucher.approve"],
  },
  {
    id: "president_vice_chancellor",
    name: "President/Vice-Chancellor",
    permissions: ["voucher.approve"],
  },
  {
    id: "super_admin",
    name: "Super Admin",
    permissions: [
      "admin.organisation.view",
      "admin.organisation.create",
      "admin.organisation.edit",
      "admin.users.view",
      "admin.users.create",
      "admin.users.edit",
      "admin.roles.view",
      "admin.roles.create",
      "admin.roles.edit",
      "admin.roles.delete",
      "admin.roles.approve",
      "admin.reviews.view",
      "admin.reviews.edit",
      "approval_rules.view",
      "approval_rules.create",
      "approval_rules.edit",
      "approval_rules.delete",
      "system.settings.view",
      "system.settings.edit",
      "file.oversee",
      "file.report.view",
      "audit.view",
    ],
  },
];

export const seedRoles = (): MockRole[] => ROLES().map((role) => ({ ...role, description: DESCRIPTIONS[role.id], retired: false, wasHeld: true }));
