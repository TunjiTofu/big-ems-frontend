import { FolderIcon } from "lucide-react";
import type { ModuleEntry } from "@/modules/types";

export const filesModule: ModuleEntry = {
  id: "files",
  label: "Files",
  icon: FolderIcon,
  href: "/files",
  requiredPermissions: ["file.view", "file.oversee", "file.report.view"],
  navItems: [
    { label: "Files", href: "/files", permissions: ["file.view"] },
    { label: "Recycle bin", href: "/files/bin", permissions: ["file.view"] },
    { label: "Private files of staff", href: "/files/staff", permissions: ["file.oversee"] },
    { label: "File reports", href: "/files/reports", permissions: ["file.report.view"] },
  ],
  homeWidgets: [],
  quickActions: [{ label: "Upload file", href: "/files", permission: "file.create" }],
  approvalTypes: [],
};
