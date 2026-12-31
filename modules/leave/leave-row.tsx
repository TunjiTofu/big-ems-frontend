"use client";

import { RequestRow } from "@/components/approvals/request-row";
import { ApprovalTrailCompact } from "@/components/shared/approval-trail";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import type { LeaveItem } from "@/lib/api/types";
import { plural } from "./request-rules";

/** One leave request in a list, with its type. Only for the person and those who oversee them. */
export function LeaveRow({ item, showRequester = false }: { item: LeaveItem; showRequester?: boolean }) {
  const { me } = useSession();
  const isInProgress = ["awaiting_approval", "returned", "declined"].includes(item.status);
  return (
    <RequestRow item={item} href={`/leave/${item.id}`} showRequester={showRequester}>
      <p>{item.leaveType}, {plural(item.workingDays, "working day")}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge status={item.status} isYourTurn={item.status === "awaiting_resumption" && item.requester.id === me.id} />
        {isInProgress && <ApprovalTrailCompact steps={item.steps} currentPersonId={me.id} />}
      </div>
    </RequestRow>
  );
}
