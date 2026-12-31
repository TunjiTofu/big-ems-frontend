import { ClipboardListIcon } from "lucide-react";
import { CashAdvancesWidget } from "@/modules/requisitions/home-widgets";
import type { ModuleEntry } from "@/modules/types";

export const requisitionsModule: ModuleEntry = {
  id: "requisitions",
  label: "Requisitions",
  icon: ClipboardListIcon,
  href: "/requisitions",
  requiredPermissions: ["requisition.create", "requisition.view"],
  navItems: [
    { label: "Requisitions", href: "/requisitions", permissions: ["requisition.create", "requisition.view"] },
    { label: "Cash advances", href: "/requisitions/advances", permissions: ["requisition.create", "requisition.view"] },
    { label: "Spending limits", href: "/requisitions/limits", permissions: ["requisition.limits.view"] },
  ],
  homeWidgets: [{ id: "cash-advances", permissions: ["requisition.advances.manage"], Widget: CashAdvancesWidget }],
  quickActions: [{ label: "New requisition", href: "/requisitions/new", permission: "requisition.create" }],
  approvalTypes: [{ id: "requisition", label: "Requisition", permission: "requisition.approve" }],
};
