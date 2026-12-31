import { BellRingIcon, Building2Icon, ClipboardCheckIcon, KeyRoundIcon, RouteIcon, ScrollTextIcon, SettingsIcon, ShieldCheckIcon, UserCogIcon } from "lucide-react";
import type { MenuGroup, ModuleEntry } from "@/modules/types";

const menuGroups: readonly MenuGroup[] = [
  {
    label: "People and access",
    items: [
      { label: "Users", href: "/admin/users", icon: UserCogIcon, permissions: ["admin.users.view"] },
      { label: "Roles", href: "/admin/roles", icon: ShieldCheckIcon, permissions: ["admin.roles.view"] },
      { label: "Sensitive access", href: "/admin/access-changes", icon: KeyRoundIcon, permissions: ["admin.roles.view"] },
      { label: "Access reviews", href: "/admin/access-reviews", icon: ClipboardCheckIcon, permissions: ["admin.reviews.view"] },
    ],
  },
  {
    label: "Setup",
    items: [
      { label: "Organisation", href: "/admin/organisation", icon: Building2Icon, permissions: ["admin.organisation.view"] },
      { label: "Approval rules", href: "/admin/approvals", icon: RouteIcon, permissions: ["approval_rules.view"] },
      { label: "Notification events", href: "/admin/notifications", icon: BellRingIcon, permissions: ["system.settings.view"] },
      { label: "System settings", href: "/admin/settings", icon: SettingsIcon, permissions: ["system.settings.view"] },
    ],
  },
  {
    label: "Records",
    items: [{ label: "Audit log", href: "/admin/audit", icon: ScrollTextIcon, permissions: ["audit.view"] }],
  },
];

export const adminModule: ModuleEntry = {
  id: "admin",
  label: "Admin",
  icon: SettingsIcon,
  href: "/admin",
  requiredPermissions: ["admin.organisation.view", "admin.users.view", "admin.roles.view", "admin.reviews.view", "approval_rules.view", "system.settings.view", "audit.view"],
  menuGroups,
  navItems: menuGroups.flatMap((group) => group.items),
  homeWidgets: [],
  approvalTypes: [],
};
