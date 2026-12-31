import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { ApprovalModule } from "@/lib/api/types";
import type { Can, Permission } from "@/lib/permissions";

/** Any one of the listed permissions is enough. */
type AnyOf = readonly Permission[];

export type NavItem = { label: string; href: string; permissions: AnyOf };

/** Screens listed one by one in the main menu, under a small heading. */
export type MenuGroup = { label: string; items: readonly (NavItem & { icon: LucideIcon })[] };

export type HomeWidget = {
  id: string;
  permissions: AnyOf;
  Widget: ComponentType;
};

export type ModuleEntry = {
  id: string;
  /** A function where the name depends on access: "My leave" for staff, "Leave" for managers. */
  label: string | ((can: Can) => string);
  icon: LucideIcon;
  href: string;
  requiredPermissions: AnyOf;
  /** The module's main screens. The first one a person may open is where the menu leads. */
  navItems: readonly NavItem[];
  homeWidgets: readonly HomeWidget[];
  approvalTypes: readonly { id: ApprovalModule; label: string; permission: Permission }[];
  /** Offered on the home page. */
  quickActions?: readonly { label: string; href: string; permission: Permission }[];
  /** Lists the module's screens in the main menu instead of one item with tabs. Must hold the same items as `navItems`. */
  menuGroups?: readonly MenuGroup[];
};
