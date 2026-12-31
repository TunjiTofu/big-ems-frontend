"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DataColumn } from "@/components/shared/data-table";
import { FilterRow, FilterSelect, UnitFilter } from "@/components/shared/list-filters";
import { Money } from "@/components/shared/money";
import { STATUSES } from "@/components/shared/status";
import { StatusBadge } from "@/components/shared/status-badge";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import { listAdvances, type listRequisitions, reportApprovalTime, reportOpenRequisitions, reportSpend } from "@/lib/api/requisitions";
import type { ApprovalTime, OpenRequisition, RequisitionItem, RequisitionSpend } from "@/lib/api/types";
import { formatDate, formatNumber } from "@/lib/format";
import { REPORTS, type Report, readListAddress } from "./address";

const plural = (count: number, word: string) => `${formatNumber(count)} ${word}${count === 1 ? "" : "s"}`;
const inDays = (hours: number) => (hours < 48 ? plural(hours, "hour") : plural(Math.round(hours / 24), "day"));

export function Reports({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { can } = useSession();
  const { params, update } = useListParams();
  const { report } = readListAddress(params, can);
  return (
    <>
      <FilterRow>
        <div className="col-span-2 sm:**:data-[slot=input-group]:w-80">
          <FilterSelect label="Report" value={report} options={(Object.keys(REPORTS) as Report[]).map((value) => ({ value, label: REPORTS[value] }))} onChange={(value) => update({ report: value === "open" ? null : value })} />
        </div>
        <UnitFilter permission="requisition.view" value={orgNodeId} onChange={(unit) => update({ unit })} />
      </FilterRow>
      {report === "open" && <OpenByAge orgNodeId={orgNodeId} />}
      {report === "time" && <Time orgNodeId={orgNodeId} />}
      {report === "spend" && <Spend orgNodeId={orgNodeId} />}
      {report === "advances" && <Unretired orgNodeId={orgNodeId} />}
    </>
  );
}
type ReportProps = { orgNodeId: string | undefined };

const OPEN_COLUMNS: DataColumn<OpenRequisition>[] = [
  { id: "id", header: "Request", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "person", header: "Name", cell: (item) => item.requester.name },
  { id: "unit", header: "Unit", cell: (item) => item.unit?.name },
  { id: "with", header: "With", cell: (item) => item.steps.find((step) => step.state === "current")?.role ?? (item.status === "returned" ? "The person who asked" : "Approved") },
  { id: "age", header: "Age", align: "right", cell: (item) => <Whole>{plural(item.ageDays, "day")}</Whole> },
  { id: "amount", header: "Amount", align: "right", cell: (item) => <Money value={item.amount ?? 0} /> },
  { id: "status", header: "Status", cell: (item) => <StatusBadge status={item.status} /> },
];
function OpenByAge({ orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const open = useQuery({ ...queries.openRequisitions({ orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      permission="requisition.view" label={REPORTS.open} columns={OPEN_COLUMNS} query={open} rowId={(item) => item.id} rowHref={(item) => `/requisitions/${item.id}`} orgNodeId={orgNodeId} empty="Nothing is open."
      exportAs={{
        file: "open-requisitions", headers: ["Request", "Name", "Unit", "With", "Age in days", "Amount (naira)", "Status"], load: (next) => reportOpenRequisitions({ orgNodeId, page: next, perPage: 100 }),
        row: (item) => [item.id, item.requester.name, item.unit?.name ?? null, item.steps.find((step) => step.state === "current")?.role ?? null, item.ageDays, (item.amount ?? 0) / 100, STATUSES[item.status].label],
      }}
    />
  );
}

const TIME_COLUMNS: DataColumn<ApprovalTime>[] = [
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "approved", header: "Approved", align: "right", cell: (row) => formatNumber(row.approved) },
  { id: "average", header: "Average time", align: "right", cell: (row) => <Whole>{inDays(row.averageHours)}</Whole> },
  { id: "longest", header: "Longest time", align: "right", cell: (row) => <Whole>{inDays(row.longestHours)}</Whole> },
];
function Time({ orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const time = useQuery({ ...queries.approvalTime({ orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <>
      <p>From the day a requisition was sent to the day its last approver signed.</p>
      <UnitTable
        permission="requisition.view" label={REPORTS.time} columns={TIME_COLUMNS} query={time} rowId={(row) => row.unit.id} orgNodeId={orgNodeId} empty="No requisition has been approved yet."
        exportAs={{ file: "approval-time", headers: ["Unit", "Approved", "Average hours", "Longest hours"], load: (next) => reportApprovalTime({ orgNodeId, page: next, perPage: 100 }), row: (row) => [row.unit.name, row.approved, row.averageHours, row.longestHours] }}
      />
    </>
  );
}

const SPEND_COLUMNS: DataColumn<RequisitionSpend>[] = [
  { id: "item", header: "Item", cell: (row) => row.item },
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "quantity", header: "Quantity", align: "right", cell: (row) => `${formatNumber(row.quantity)} ${row.unitOfMeasure}` },
  { id: "requests", header: "Requests", align: "right", cell: (row) => formatNumber(row.requests) },
  { id: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amount} /> },
];
function Spend({ orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const spend = useQuery({ ...queries.requisitionSpend({ orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <>
      <p>Approved requisitions, at their estimated costs. A retired advance counts what was really spent.</p>
      <UnitTable
        permission="requisition.view" label={REPORTS.spend} columns={SPEND_COLUMNS} query={spend} rowId={(row) => row.id} orgNodeId={orgNodeId} empty="No requisition has been approved yet."
        exportAs={{ file: "requisition-spend", headers: ["Item", "Unit", "Quantity", "Measure", "Requests", "Amount (naira)"], load: (next) => reportSpend({ orgNodeId, page: next, perPage: 100 }), row: (row) => [row.item, row.unit.name, row.quantity, row.unitOfMeasure, row.requests, row.amount / 100] }}
      />
    </>
  );
}

export const ADVANCE_COLUMNS: DataColumn<RequisitionItem>[] = [
  { id: "id", header: "Request", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "person", header: "Name", cell: (item) => item.requester.name },
  { id: "unit", header: "Unit", cell: (item) => item.unit?.name },
  { id: "released", header: "Released", cell: (item) => (item.advance?.released ? <Whole>{formatDate(item.advance.released.on)}</Whole> : "Not yet") },
  { id: "due", header: "Retire by", cell: (item) => item.advance && <Whole>{formatDate(item.advance.retireBy)}</Whole> },
  { id: "late", header: "Days overdue", align: "right", cell: (item) => formatNumber(item.advance?.daysOverdue ?? 0) },
  { id: "amount", header: "Amount", align: "right", cell: (item) => <Money value={item.amount ?? 0} /> },
  { id: "status", header: "Status", cell: (item) => <StatusBadge status={item.status} /> },
];
export const advanceExport = (file: string, load: (page: number) => ReturnType<typeof listRequisitions>) => ({
  file, load, headers: ["Request", "Name", "Unit", "Released", "Retire by", "Days overdue", "Amount (naira)", "Status"],
  row: (item: RequisitionItem) => [item.id, item.requester.name, item.unit?.name ?? null, item.advance?.released?.on ?? null, item.advance?.retireBy ?? null, item.advance?.daysOverdue ?? 0, (item.amount ?? 0) / 100, STATUSES[item.status].label],
});
/** Money that is out and not yet accounted for, the longest overdue first. */
function Unretired({ orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const advances = useQuery({ ...queries.advances({ tab: "unretired", orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      permission="requisition.view" label={REPORTS.advances} columns={ADVANCE_COLUMNS} query={advances} rowId={(item) => item.id} rowHref={(item) => `/requisitions/${item.id}`} orgNodeId={orgNodeId} empty="Every advance has been retired."
      exportAs={advanceExport("unretired-advances", (next) => listAdvances({ tab: "unretired", orgNodeId, page: next, perPage: 100 }))}
    />
  );
}
