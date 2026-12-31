import type { RequestStatus } from "@/lib/api/types";

export const TEAM_TABS = ["requests", "balances", "late", "reports"] as const;
export const TEAM_STATUSES = ["awaiting_approval", "returned", "approved", "on_leave", "awaiting_resumption", "completed", "declined", "cancelled"] as const satisfies readonly RequestStatus[];
export const REPORTS = { taken: "Leave taken by type and unit", upcoming: "Upcoming absences, next 30 days", none: "People who have taken no leave", liability: "Unused annual leave by unit" } as const;
export type Report = keyof typeof REPORTS;

/** `?tab=reports&report=liability`, `?status=on_leave&type=annual`. */
export function readTeamAddress(params: URLSearchParams) {
  return {
    tab: TEAM_TABS.find((tab) => tab === params.get("tab")) ?? "requests",
    status: TEAM_STATUSES.find((status) => status === params.get("status")),
    type: params.get("type") ?? undefined,
    report: (Object.keys(REPORTS) as Report[]).find((report) => report === params.get("report")) ?? "taken",
  };
}
