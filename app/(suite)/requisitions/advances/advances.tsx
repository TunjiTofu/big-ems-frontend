"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { FilterRow, UnitFilter } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { queries, readUnit } from "@/lib/api/queries";
import { listAdvances } from "@/lib/api/requisitions";
import type { AdvanceTab } from "@/lib/api/types";
import { advanceTabs, readAdvanceTab } from "../address";
import { ADVANCE_COLUMNS, advanceExport } from "../reports";

type ShownTab = Exclude<AdvanceTab, "unretired">;
const TABS: Record<ShownTab, { label: string; empty: string; text?: string }> = {
  mine: { label: "Mine", empty: "You have no cash advances." },
  release: { label: "To release", empty: "No money is waiting to be released.", text: "These advances are approved. Open one to record that the money was paid out." },
  review: { label: "To check", empty: "No receipts are waiting to be checked.", text: "Receipts were sent for these advances. Open one to accept or return them." },
  overdue: { label: "Overdue", empty: "No advance is overdue.", text: "These people cannot ask for another advance until they retire this one." },
  all: { label: "All", empty: "Nobody has asked for a cash advance yet." },
};

// Nothing is released or late before the money is paid out.
const RELEASE_COLUMNS = ADVANCE_COLUMNS.filter((column) => column.id !== "released" && column.id !== "late");

export function Advances() {
  const { can, unitId } = useSession();
  const { params, page, update, addressOf } = useListParams();
  const tab = readAdvanceTab(params, can) as ShownTab;
  const orgNodeId = tab === "mine" ? undefined : readUnit(params, unitId);
  const advances = useQuery({ ...queries.advances({ tab, orgNodeId, page }), placeholderData: keepPreviousData });
  const counts = advances.data?.meta.counts;
  const tabs = advanceTabs(can) as ShownTab[];
  const { empty, text, label } = TABS[tab];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Cash advances" primaryAction={can("requisition.create") && <Link href="/requisitions/new?type=advance" className={buttonVariants()}>Ask for an advance</Link>} />
      {tabs.length > 1 && (
        <StatusTabs
          label="Cash advances" value={tab} hrefFor={(value) => addressOf({ tab: value })} onChange={(value) => update({ tab: value })}
          tabs={tabs.map((value) => ({ value, label: TABS[value].label, count: value === "all" || value === "mine" ? undefined : counts?.[value], isYourTurn: value === "release" || value === "review" }))}
        />
      )}
      {text && <p>{text}</p>}
      {tab !== "mine" && <FilterRow><UnitFilter permission="requisition.view" value={orgNodeId} onChange={(unit) => update({ unit })} /></FilterRow>}
      <UnitTable
        permission="requisition.view" label={`Cash advances: ${label.toLowerCase()}`} columns={tab === "release" ? RELEASE_COLUMNS : ADVANCE_COLUMNS} query={advances} rowId={(item) => item.id} rowHref={(item) => `/requisitions/${item.id}`} orgNodeId={orgNodeId} empty={empty}
        exportAs={tab === "mine" ? undefined : advanceExport(`cash-advances-${tab}`, (next) => listAdvances({ tab, orgNodeId, page: next, perPage: 100 }))}
      />
    </div>
  );
}
