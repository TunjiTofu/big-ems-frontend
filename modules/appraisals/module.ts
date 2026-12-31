import { TargetIcon } from "lucide-react";
import { MyAppraisalWidget, OverdueAppraisalsWidget } from "@/modules/appraisals/home-widgets";
import type { ModuleEntry } from "@/modules/types";

export const appraisalsModule: ModuleEntry = {
  id: "appraisals",
  label: (can) => (can("appraisal.view") || can("appraisal.review") ? "Appraisals" : "My appraisal"),
  icon: TargetIcon,
  href: "/appraisals",
  requiredPermissions: ["appraisal.own", "appraisal.review", "appraisal.view"],
  navItems: [
    { label: "My appraisals", href: "/appraisals", permissions: ["appraisal.own"] },
    { label: "Team appraisals", href: "/appraisals/team", permissions: ["appraisal.review", "appraisal.view"] },
    { label: "Cycles", href: "/appraisals/cycles", permissions: ["appraisal.settings.view"] },
    { label: "KPI library", href: "/appraisals/library", permissions: ["appraisal.settings.view"] },
  ],
  homeWidgets: [
    { id: "my-appraisal", permissions: ["appraisal.own"], Widget: MyAppraisalWidget },
    { id: "overdue-appraisals", permissions: ["appraisal.review", "appraisal.view"], Widget: OverdueAppraisalsWidget },
  ],
  approvalTypes: [],
};
