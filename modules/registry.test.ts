import { FolderIcon } from "lucide-react";
import { expect, it } from "vitest";
import { createCan } from "@/lib/permissions";
import { grantsFor } from "@/lib/mock/http";
import { createStore } from "@/lib/mock/store";
import { MODULES, isSignatoryOnly, mainMenu, moduleFor, navItemFor, visibleModules } from "@/modules/registry";

const store = createStore();
const canFor = (id: string) => createCan(id, grantsFor(store, store.people.find((person) => person.id === id)!));
const menu = (id: string) => visibleModules(canFor(id)).map((entry) => entry.label);

it.each([
  ["demo-staff", ["My leave", "My appraisal", "Requisitions", "Files"]],
  ["demo-supervisor", ["Staff", "Leave", "Appraisals", "Requisitions", "Files"]],
  ["demo-unit-manager", ["Staff", "Leave", "Appraisals", "Requisitions", "Files"]],
  ["demo-guest-house-manager", ["Staff", "Leave", "Appraisals", "Requisitions", "Guest vouchers", "Files"]],
  ["demo-hr", ["Staff", "Leave", "Appraisals", "Requisitions", "Files"]],
  ["demo-finance", ["My leave", "My appraisal", "Requisitions", "Guest vouchers", "Files"]],
  ["demo-md", ["Staff", "Leave", "Appraisals", "Requisitions", "Guest vouchers", "Files"]],
  ["demo-auditor", ["Staff", "Leave", "Appraisals", "Requisitions", "Guest vouchers", "Files", "Admin"]],
  ["demo-store", ["My leave", "My appraisal", "Requisitions", "Files"]],
  ["demo-requester", ["Guest vouchers"]],
  ["demo-admin", ["Files", "Admin"]],
  ["demo-hod", []],
])("shows %s the right modules", (id, labels) => expect(menu(id)).toEqual(labels));

it("gives only university signatories the reduced shell", () => {
  const reduced = store.people.filter((person) => person.demoRole && isSignatoryOnly(canFor(person.id)));
  expect(reduced.map((person) => person.id)).toEqual(["demo-hod", "demo-dean", "demo-director", "demo-president"]);
});
it("leads to the first screen a person may open", () => {
  const admin = visibleModules(canFor("demo-auditor")).find((entry) => entry.id === "admin");
  expect(admin?.href).toBe("/admin/users");
  expect(admin?.navItems.map((item) => item.label)).toHaveLength(9);
});
it.each(["demo-admin", "demo-auditor"])("lists every admin screen in the menu of %s", (id) => {
  const { modules, groups } = mainMenu(canFor(id));
  expect(modules.map((entry) => entry.id)).not.toContain("admin");
  expect(groups.map((group) => [group.label, group.items.map((item) => item.label)])).toEqual([
    ["People and access", ["Users", "Roles", "Sensitive access", "Access reviews"]],
    ["Setup", ["Organisation", "Approval rules", "Notification events", "System settings"]],
    ["Records", ["Audit log"]],
  ]);
});
it("lists only the admin screens a person may open, and no empty group", () => {
  const { groups } = mainMenu((permission) => permission === "audit.view");
  expect(groups.map((group) => group.label)).toEqual(["Records"]);
  expect(mainMenu(canFor("demo-hr")).groups).toEqual([]);
});
it("shows a new module after one added entry", () => {
  const extra = {
    id: "budgets", label: "Budgets", icon: FolderIcon, href: "/budgets", requiredPermissions: ["file.view"],
    navItems: [{ label: "Budgets", href: "/budgets", permissions: ["file.view"] }], homeWidgets: [], approvalTypes: [],
  } as const;
  expect(visibleModules(canFor("demo-staff"), [...MODULES, extra]).at(-1)?.label).toBe("Budgets");
});
it("finds the most specific menu item for an address", () => {
  const { navItems } = moduleFor("/leave/team/x")!;
  expect(navItemFor(navItems, "/leave/team/x")?.label).toBe("Team leave");
  expect(navItemFor(navItems, "/leave/new")?.label).toBe("My leave");
  expect(moduleFor("/leaves")).toBeNull();
});
it("keeps every address and id unique", () => {
  const addresses = MODULES.flatMap((entry) => entry.navItems.map((item) => item.href));
  expect(new Set(addresses).size).toBe(addresses.length);
  expect(new Set(MODULES.map((entry) => entry.id)).size).toBe(MODULES.length);
});
