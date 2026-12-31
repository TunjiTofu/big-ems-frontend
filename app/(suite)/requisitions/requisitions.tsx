"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { RequestRow, RequestRowsSkeleton } from "@/components/approvals/request-row";
import { ApprovalTrailCompact } from "@/components/shared/approval-trail";
import type { DataColumn } from "@/components/shared/data-table";
import { FilterRow, FilterSelect, UnitFilter } from "@/components/shared/list-filters";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { EmptyState } from "@/components/shared/states";
import { STATUSES } from "@/components/shared/status";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { queries, readUnit } from "@/lib/api/queries";
import { listRequisitions } from "@/lib/api/requisitions";
import type { RequisitionItem } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { REQUISITION_TYPES, TYPE_IDS } from "@/modules/requisitions/rules";
import { LIST_STATUSES, listTabs, readListAddress } from "./address";
import { Reports } from "./reports";

const TAB_NAMES = { mine: "Mine", unit: "My unit", all: "All", reports: "Reports" };

export function Requisitions() {
  const { can, unitId } = useSession();
  const { params, update, addressOf } = useListParams();
  const { tab } = readListAddress(params, can);
  const tabs = listTabs(can);
  const orgNodeId = readUnit(params, unitId);
  const addressFor = (value: string) => ({ tab: value === tabs[0] ? null : value, status: null, type: null, report: null });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Requisitions" primaryAction={can("requisition.create") && <Link href="/requisitions/new" className={buttonVariants()}>New requisition</Link>} />
      {tabs.length > 1 && (
        <StatusTabs label="Requisitions" value={tab} hrefFor={(value) => addressOf(addressFor(value))} onChange={(value) => update(addressFor(value))} tabs={tabs.map((value) => ({ value, label: TAB_NAMES[value] }))} />
      )}
      {tab === "mine" && <Mine />}
      {tab === "unit" && <List scope="unit" orgNodeId={undefined} />}
      {tab === "all" && <List scope="all" orgNodeId={orgNodeId} />}
      {tab === "reports" && <Reports orgNodeId={orgNodeId} />}
    </div>
  );
}

const IN_APPROVAL = ["awaiting_approval", "returned", "declined"];

function Mine() {
  const { me } = useSession();
  const { page, update } = useListParams();
  const mine = useQuery({ ...queries.requisitions({ scope: "mine", page }), placeholderData: keepPreviousData });
  const drafts = useQuery(queries.requisitionDrafts()).data?.data ?? [];
  return (
    <section aria-label="My requisitions" className="rounded-lg border bg-card">
      <QueryView query={mine} skeleton={<RequestRowsSkeleton />}>
        {({ data, meta }) =>
          data.length === 0 && drafts.length === 0 ? (
            <EmptyState action={{ label: "New requisition", href: "/requisitions/new" }}>You have not asked for anything yet.</EmptyState>
          ) : (
            <>
              <ul className="divide-y">
                {page === 1 && drafts.map((draft) => (
                  <li key={draft.typeId} className="relative flex flex-col gap-1 px-4 py-3 hover:bg-accent/60 sm:px-5">
                    <Link href={`/requisitions/new?type=${draft.typeId}`} className="w-fit font-medium text-primary after:absolute after:inset-0">Unfinished requisition: {REQUISITION_TYPES[draft.typeId].name.toLowerCase()}</Link>
                    <div className="type-small flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground"><StatusBadge status="draft" /> <span>Saved <RelativeTime value={draft.savedAt} /></span></div>
                  </li>
                ))}
                {data.map((item) => (
                  <li key={item.id} className="first:*:rounded-t-lg last:*:rounded-b-lg">
                    <RequestRow item={item} href={`/requisitions/${item.id}`} showRequester={false}>
                      <p className="break-words">{item.requisitionType}. {item.purpose}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <StatusBadge status={item.status} />
                        {IN_APPROVAL.includes(item.status) && <ApprovalTrailCompact steps={item.steps} currentPersonId={me.id} />}
                        {(item.status === "released" || item.status === "overdue") && item.advance && <span className="type-small text-muted-foreground">Retire by {formatDate(item.advance.retireBy)}</span>}
                      </div>
                    </RequestRow>
                  </li>
                ))}
              </ul>
              {meta.total > meta.perPage && <div className="border-t p-4"><Pagination meta={meta} onPageChange={(next) => update({ page: next > 1 ? next : null })} /></div>}
            </>
          )
        }
      </QueryView>
    </section>
  );
}

function TurnBadge({ item }: { item: RequisitionItem }) {
  const { me } = useSession();
  return <StatusBadge status={item.status} isYourTurn={item.steps.some((step) => step.state === "current" && step.person?.id === me.id)} />;
}
const COLUMNS: DataColumn<RequisitionItem>[] = [
  { id: "id", header: "Request", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "person", header: "Name", cell: (item) => item.requester.name },
  { id: "amount", header: "Amount", align: "right", cell: (item) => <Money value={item.amount ?? 0} /> },
  { id: "status", header: "Status", cell: (item) => <TurnBadge item={item} /> },
  { id: "unit", header: "Unit", cell: (item) => item.unit?.name },
  { id: "type", header: "Type", cell: (item) => item.requisitionType },
  { id: "needed", header: "Needed by", cell: (item) => <Whole>{formatDate(item.neededBy)}</Whole> },
  { id: "purpose", header: "Purpose", cell: (item) => item.purpose },
];

function List({ scope, orgNodeId }: { scope: "unit" | "all"; orgNodeId: string | undefined }) {
  const { can } = useSession();
  const { params, page, update } = useListParams();
  const { status, type } = readListAddress(params, can);
  const query = { scope, status, type, orgNodeId };
  const items = useQuery({ ...queries.requisitions({ ...query, page }), placeholderData: keepPreviousData });
  return (
    <>
      <FilterRow>
        {scope === "all" && <UnitFilter permission="requisition.view" value={orgNodeId} onChange={(unit) => update({ unit })} />}
        <FilterSelect label="Status" value={status ?? ""} options={[{ value: "", label: "Any status" }, ...LIST_STATUSES.map((value) => ({ value, label: STATUSES[value].label }))]} onChange={(value) => update({ status: value })} />
        <FilterSelect label="Type" value={type ?? ""} options={[{ value: "", label: "All types" }, ...TYPE_IDS.map((value) => ({ value, label: REQUISITION_TYPES[value].name }))]} onChange={(value) => update({ type: value })} />
      </FilterRow>
      <UnitTable
        permission="requisition.view" label="Requisitions" columns={COLUMNS} query={items} rowId={(item) => item.id} rowHref={(item) => `/requisitions/${item.id}`} orgNodeId={orgNodeId}
        empty={scope === "unit" ? "Nobody in your unit has asked for anything yet." : "Nobody has asked for anything yet."}
        filters={[status && `Status: ${STATUSES[status].label}`, type && `Type: ${REQUISITION_TYPES[type].name}`]}
        clear={{ status: null, type: null }}
        exportAs={{
          file: "requisitions", headers: ["Request", "Name", "Unit", "Type", "Budget line", "Purpose", "Needed by", "Amount (naira)", "Status"],
          load: (next) => listRequisitions({ ...query, page: next, perPage: 100 }),
          row: (item) => [item.id, item.requester.name, item.unit?.name ?? null, item.requisitionType, item.budgetLine, item.purpose, item.neededBy, (item.amount ?? 0) / 100, STATUSES[item.status].label],
        }}
      />
    </>
  );
}
