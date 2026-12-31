/**
 * Access is role + scope. The API returns grants: a permission and where it applies.
 * Screens ask `can(permission, scope)` and never check role names.
 * `modules/admin/permission-catalogue.ts` explains each one in plain words.
 */
export const PERMISSIONS = [
  "staff.view",
  "staff.create",
  "staff.edit",
  "staff.delete",
  // Bank, tax and pension numbers, and medical certificates.
  "staff.sensitive.view",
  "leave.view",
  "leave.create",
  "leave.edit",
  "leave.delete",
  "leave.approve",
  "leave.settings.view",
  "leave.settings.edit",
  "appraisal.own",
  "appraisal.review",
  "appraisal.view",
  "appraisal.settings.view",
  "appraisal.settings.edit",
  "requisition.view",
  "requisition.create",
  "requisition.edit",
  "requisition.delete",
  "requisition.approve",
  // Records what was supplied. Never for the person's own request.
  "requisition.fulfil",
  // Pays out cash advances and checks how they were spent.
  "requisition.advances.manage",
  "requisition.limits.view",
  "requisition.limits.create",
  "requisition.limits.edit",
  "voucher.view",
  "voucher.create",
  "voucher.edit",
  "voucher.delete",
  "voucher.approve",
  "voucher.charge",
  "voucher.settle",
  "voucher.price.view",
  "voucher.price.create",
  "voucher.price.edit",
  "file.view",
  "file.create",
  "file.edit",
  "file.delete",
  "file.share",
  // Manages every file in a unit's shared space.
  "file.space.manage",
  // Opens anybody's private files. Every opening is logged.
  "file.oversee",
  "file.report.view",
  "delegation.manage",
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
  "audit.view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** `scopePath` is an organisation path such as `big.guest-house`. Null means own records only. */
export type Grant = { permission: Permission; scopePath: string | null };

export type Scope = {
  /** Path of the organisation node the record belongs to. */
  orgPath?: string;
  /** The person the record belongs to. */
  personId?: string;
};

export type Can = (permission: Permission, scope?: Scope) => boolean;

/** True when `path` is `ancestor` or sits below it. */
export function isWithin(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}.`);
}

/**
 * Without a scope, `can` answers "does this person hold the permission anywhere?", which suits
 * menus. For a record, always pass its scope.
 */
export function createCan(personId: string, grants: readonly Grant[]): Can {
  return (permission, scope) =>
    grants.some((grant) => {
      if (grant.permission !== permission) return false;
      if (!scope) return true;
      if (grant.scopePath === null) return scope.personId === personId;
      return scope.orgPath !== undefined && isWithin(scope.orgPath, grant.scopePath);
    });
}
