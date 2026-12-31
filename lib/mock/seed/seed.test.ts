import { expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import { createStore } from "@/lib/mock/store";

const store = createStore();
const staff = store.people.filter((person) => person.staffNo !== null);

it("has the seven units and an empty sample unit, each real one with two or three departments", () => {
  const units = store.orgNodes.filter((node) => node.kind === "unit");
  expect(units.pop()?.name).toBe("Sample unit (empty)");
  expect(units.map((unit) => unit.name)).toEqual([
    "Supermarket", "Restaurants", "Guest house", "Block industry", "Water industry", "Food sales outlets", "Bookshop",
  ]);
  for (const unit of units) {
    const count = store.orgNodes.filter((node) => node.parentId === unit.id).length;
    expect(count).toBeGreaterThanOrEqual(2);
    expect(count).toBeLessThanOrEqual(3);
  }
});
it("has about 60 staff in all seven units, none in the sample unit, a long name, people without email and people who left", () => {
  expect(staff).toHaveLength(65);
  const populated = (id: string) => staff.some((person) =>
    store.orgNodes.find((node) => node.id === person.org_node_id)!.path.split(".").includes(id));
  for (const unit of store.orgNodes.filter((node) => node.kind === "unit")) {
    expect(populated(unit.id)).toBe(unit.id !== "sample-unit");
  }
  expect(staff.some((person) => person.name.length > 50)).toBe(true);
  expect(staff.some((person) => person.email === null)).toBe(true);
  expect(staff.some((person) => person.status === "ended")).toBe(true);
});
it("has unique ids, names and staff numbers, and only example.com addresses", () => {
  for (const key of ["id", "name"] as const) expect(new Set(store.people.map((p) => p[key])).size).toBe(store.people.length);
  expect(new Set(staff.map((p) => p.staffNo)).size).toBe(staff.length);
  for (const { email } of store.people) if (email) expect(email).toMatch(/^[a-z.]+@example\.com$/);
});
it("has one demo person per role", () => {
  expect(store.people.flatMap((person) => person.demoRole ?? []).sort()).toEqual([
    "Central Store Officer", "Dean", "Director", "Group Finance", "Group HR", "Group MD", "Guest House Manager",
    "Head of Department", "Internal Auditor", "President/Vice-Chancellor", "Second Super Admin", "Staff", "Super Admin (BIG ICT)",
    "Supervisor", "Unit Manager", "Voucher requester",
  ]);
});
it("refers only to nodes, roles and permissions that exist", () => {
  const nodes = new Set(store.orgNodes.map((node) => node.id));
  const roles = new Set(store.roles.map((role) => role.id));
  for (const person of store.people) {
    expect(nodes).toContain(person.org_node_id);
    for (const role of person.roles) {
      expect(roles).toContain(role.roleId);
      if (role.orgNodeId) expect(nodes).toContain(role.orgNodeId);
    }
  }
  for (const rule of store.approvalRules) for (const step of rule.steps) expect(roles).toContain(step.role);
  for (const role of store.roles) for (const permission of role.permissions) expect(PERMISSIONS).toContain(permission);
});
it("gives the Internal Auditor nothing beyond viewing, apart from their own staff permissions", () => {
  const auditor = store.roles.find((role) => role.id === "internal_auditor");
  for (const permission of auditor!.permissions) expect(permission).toMatch(/\.(view|oversee)$/);
});
it("gives every approver in a rule the permission to approve that kind of request", () => {
  const check = (module: string, roleId: string) =>
    expect(store.roles.find((role) => role.id === roleId)?.permissions, `${roleId} on ${module}`).toContain(`${module}.approve`);
  for (const rule of store.approvalRules) for (const step of rule.steps) check(rule.module, step.role);
  for (const [module, step] of Object.entries(store.fallbackApprovers)) if (step) check(module, step.role);
});
