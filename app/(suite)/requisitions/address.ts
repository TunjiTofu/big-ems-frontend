import type { AdvanceTab, RequestStatus } from "@/lib/api/types";
import type { Can } from "@/lib/permissions";
import { TYPE_IDS } from "@/modules/requisitions/rules";

const TABS = ["mine", "unit", "all", "reports"] as const;
export type ListTab = (typeof TABS)[number];
export const LIST_STATUSES = ["awaiting_approval", "returned", "approved", "being_fulfilled", "partly_fulfilled", "fulfilled", "released", "retirement_submitted", "retired", "overdue", "declined", "cancelled"] as const satisfies readonly RequestStatus[];
export const REPORTS = { open: "Open requisitions by age", time: "Approval time by unit", spend: "Spend by unit and item", advances: "Unretired advances" } as const;
export type Report = keyof typeof REPORTS;

/** The tabs a person has: their own requisitions, and those they may look into. */
export const listTabs = (can: Can): ListTab[] => TABS.filter((tab) => can(tab === "mine" ? "requisition.create" : "requisition.view"));

/** `?tab=all&status=approved&type=purchase`, `?tab=reports&report=spend`. */
export function readListAddress(params: URLSearchParams, can: Can) {
  const tabs = listTabs(can);
  return {
    tab: tabs.find((tab) => tab === params.get("tab")) ?? tabs[0],
    status: LIST_STATUSES.find((status) => status === params.get("status")),
    type: TYPE_IDS.find((type) => type === params.get("type")),
    report: (Object.keys(REPORTS) as Report[]).find((report) => report === params.get("report")) ?? "open",
  };
}

export function advanceTabs(can: Can): AdvanceTab[] {
  return [
    ...(can("requisition.create") ? (["mine"] as const) : []),
    ...(can("requisition.advances.manage") ? (["release", "review"] as const) : []),
    ...(can("requisition.view") ? (["overdue", "all"] as const) : []),
  ];
}
/** Opens on the first tab with work in it when the address names none. */
export const readAdvanceTab = (params: URLSearchParams, can: Can): AdvanceTab => {
  const tabs = advanceTabs(can);
  return tabs.find((tab) => tab === params.get("tab")) ?? (tabs.includes("release") ? "release" : tabs[0]);
};
