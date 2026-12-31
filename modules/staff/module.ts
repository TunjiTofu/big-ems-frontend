import { UsersIcon } from "lucide-react";
import type { ModuleEntry } from "@/modules/types";

export const staffModule: ModuleEntry = {
  id: "staff",
  label: "Staff",
  icon: UsersIcon,
  href: "/staff",
  requiredPermissions: ["staff.view"],
  navItems: [{ label: "Directory", href: "/staff", permissions: ["staff.view"] }],
  homeWidgets: [],
  approvalTypes: [],
};
