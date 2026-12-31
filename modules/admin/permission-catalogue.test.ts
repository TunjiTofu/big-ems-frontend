import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import { ACCESS_CONFLICTS, ALL_PERMISSIONS, PERMISSION_MENUS, conflictsBetween, isSensitive } from "./permission-catalogue";

describe("the permission catalogue", () => {
  it("explains every permission once", () => {
    expect(ALL_PERMISSIONS.map(({ id }) => id).sort()).toEqual([...PERMISSIONS].sort());
  });
  it("has each main action at most once in a menu", () => {
    for (const menu of PERMISSION_MENUS) {
      const main = menu.permissions.map(({ action }) => action).filter((action) => action !== "extra");
      expect(new Set(main).size, menu.id).toBe(main.length);
    }
  });
  it("marks bank details, private files and admin rights as sensitive", () => {
    for (const id of ["staff.sensitive.view", "file.oversee", "admin.users.edit", "admin.roles.approve", "approval_rules.edit", "system.settings.edit"] as const) expect(isSensitive(id), id).toBe(true);
    for (const id of ["leave.approve", "audit.view", "requisition.approve"] as const) expect(isSensitive(id), id).toBe(false);
  });
  it("finds conflicts between two roles, not inside one", () => {
    const staff = { id: "staff", permissions: ["requisition.create"] as const };
    const finance = { id: "finance", permissions: ["requisition.advances.manage", "requisition.create"] as const };
    expect(conflictsBetween([staff, finance]).map(({ id }) => id)).toEqual(["advance"]);
    expect(conflictsBetween([finance])).toEqual([]);
    expect(new Set(ACCESS_CONFLICTS.map(({ id }) => id)).size).toBe(ACCESS_CONFLICTS.length);
  });
});
