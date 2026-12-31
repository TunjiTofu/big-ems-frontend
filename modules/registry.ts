import type { ApprovalModule } from "@/lib/api/types";
import type { Can } from "@/lib/permissions";
import { adminModule } from "@/modules/admin/module";
import { appraisalsModule } from "@/modules/appraisals/module";
import { filesModule } from "@/modules/files/module";
import { leaveModule } from "@/modules/leave/module";
import { requisitionsModule } from "@/modules/requisitions/module";
import { staffModule } from "@/modules/staff/module";
import type { MenuGroup, ModuleEntry, NavItem } from "@/modules/types";
import { vouchersModule } from "@/modules/vouchers/module";

/** To add a module, add its entry here. The sidebar, home tiles, search and inbox read this list. */
export const MODULES: readonly ModuleEntry[] = [
  staffModule,
  leaveModule,
  appraisalsModule,
  requisitionsModule,
  vouchersModule,
  filesModule,
  adminModule,
];

/** A module as one person sees it: only the screens they may open. */
export type VisibleModule = Pick<ModuleEntry, "id" | "icon"> & { label: string; href: string; navItems: NavItem[]; menuGroups?: MenuGroup[] };

export function visibleModules(can: Can, modules: readonly ModuleEntry[] = MODULES): VisibleModule[] {
  const mayOpen = (item: NavItem) => item.permissions.some((permission) => can(permission));
  return modules.flatMap((entry) => {
    const navItems = entry.navItems.filter(mayOpen);
    if (navItems.length === 0 || !entry.requiredPermissions.some((permission) => can(permission))) return [];
    const { id, icon, label } = entry;
    const menuGroups = entry.menuGroups?.map((group) => ({ ...group, items: group.items.filter(mayOpen) })).filter((group) => group.items.length > 0);
    return [{ id, icon, menuGroups, label: typeof label === "string" ? label : label(can), href: navItems[0].href, navItems }];
  });
}

/** The main menu: one item for most modules, then the groups of those that list every screen. */
export function mainMenu(can: Can): { modules: VisibleModule[]; groups: MenuGroup[] } {
  const visible = visibleModules(can);
  return { modules: visible.filter((entry) => !entry.menuGroups), groups: visible.flatMap((entry) => entry.menuGroups ?? []) };
}

const contains = (href: string, path: string) => path === href || path.startsWith(`${href}/`);

/** The most specific menu item that covers an address: `/leave/team/x` belongs to `/leave/team`. */
export function navItemFor<T extends { href: string }>(items: readonly T[], path: string): T | null {
  return items.filter((item) => contains(item.href, path)).sort((a, b) => b.href.length - a.href.length)[0] ?? null;
}

export const moduleFor = (path: string, modules: readonly ModuleEntry[] = MODULES): ModuleEntry | null =>
  modules.find((entry) => contains(entry.href, path)) ?? null;

/** University signatories use BIG-EMS only to sign, so they get a reduced shell. */
export const isSignatoryOnly = (can: Can): boolean => can("voucher.approve") && visibleModules(can).length === 0;

export const approvalTypes = () => MODULES.flatMap((entry) => entry.approvalTypes);

/** "Leave request", "Requisition", "Guest voucher". */
export const requestName = (id: ApprovalModule): string => approvalTypes().find((type) => type.id === id)?.label ?? "Request";

/** What a person may start from the home page. */
export const quickActionsFor = (can: Can) => MODULES.flatMap((entry) => entry.quickActions ?? []).filter((action) => can(action.permission));

export const homeWidgetsFor = (can: Can) =>
  MODULES.flatMap((entry) => entry.homeWidgets).filter((widget) => widget.permissions.some((permission) => can(permission)));
