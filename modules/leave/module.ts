import { CalendarDaysIcon } from "lucide-react";
import { AwayThisWeekWidget, LeaveBalanceWidget } from "@/modules/leave/home-widgets";
import type { ModuleEntry } from "@/modules/types";

export const leaveModule: ModuleEntry = {
  id: "leave",
  label: (can) => (can("leave.view") ? "Leave" : "My leave"),
  icon: CalendarDaysIcon,
  href: "/leave",
  requiredPermissions: ["leave.create", "leave.view"],
  navItems: [
    { label: "My leave", href: "/leave", permissions: ["leave.create"] },
    { label: "Team leave", href: "/leave/team", permissions: ["leave.view"] },
    { label: "Calendar", href: "/leave/calendar", permissions: ["leave.create", "leave.view"] },
    { label: "Leave plan", href: "/leave/plan", permissions: ["leave.create", "leave.view"] },
    { label: "Leave settings", href: "/leave/settings", permissions: ["leave.settings.view"] },
  ],
  homeWidgets: [
    { id: "leave-balance", permissions: ["leave.create"], Widget: LeaveBalanceWidget },
    { id: "away-this-week", permissions: ["leave.view"], Widget: AwayThisWeekWidget },
  ],
  quickActions: [{ label: "Request leave", href: "/leave/new", permission: "leave.create" }],
  approvalTypes: [{ id: "leave", label: "Leave request", permission: "leave.approve" }],
};
