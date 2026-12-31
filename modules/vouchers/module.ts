import { TicketCheckIcon } from "lucide-react";
import { AwaitingSettlementWidget } from "@/modules/vouchers/home-widgets";
import type { ModuleEntry } from "@/modules/types";

export const vouchersModule: ModuleEntry = {
  id: "vouchers",
  label: "Guest vouchers",
  icon: TicketCheckIcon,
  href: "/vouchers",
  // University signatories hold only voucher.approve, so they work from the approvals inbox.
  requiredPermissions: ["voucher.create", "voucher.view", "voucher.charge", "voucher.settle"],
  navItems: [
    { label: "Vouchers", href: "/vouchers", permissions: ["voucher.create", "voucher.view"] },
    { label: "Front desk", href: "/vouchers/front-desk", permissions: ["voucher.charge"] },
    { label: "Settlement", href: "/vouchers/settlement", permissions: ["voucher.settle"] },
    { label: "Prices", href: "/vouchers/prices", permissions: ["voucher.price.edit", "voucher.price.view"] },
  ],
  homeWidgets: [{ id: "awaiting-settlement", permissions: ["voucher.settle"], Widget: AwaitingSettlementWidget }],
  quickActions: [{ label: "New guest voucher", href: "/vouchers/new", permission: "voucher.create" }],
  approvalTypes: [{ id: "voucher", label: "Guest voucher", permission: "voucher.approve" }],
};
