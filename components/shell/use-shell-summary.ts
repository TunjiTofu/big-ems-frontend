"use client";

import { useQuery } from "@tanstack/react-query";
import { getShellSummary } from "@/lib/api/session";

/** The counts beside Approvals and Notifications, refreshed every minute. */
export function useShellSummary() {
  const summary = useQuery({
    queryKey: ["shell-summary"],
    queryFn: ({ signal }) => getShellSummary({ signal }),
    refetchInterval: 60_000,
  });
  return summary.data?.data ?? { approvalsWaiting: 0, unreadNotifications: 0, delegation: null };
}
