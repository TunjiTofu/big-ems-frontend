"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DataColumn } from "@/components/shared/data-table";
import { FilterRow, FilterSelect, UnitFilter } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { EmptyState, TableSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { useListParams } from "@/hooks/use-list-params";
import { reportCompletion, reportKpis, reportSpread, reportTraining } from "@/lib/api/appraisals";
import { queries, readUnit } from "@/lib/api/queries";
import type { AppraisalCompletion, AppraisalCycleSummary, KpiAchievement, RatingSpread, TeamAppraisal, TrainingNeed } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { STAGE_LABELS } from "@/modules/appraisals/rules";
import { daysLeft, holderText } from "@/modules/appraisals/text";
import { REPORTS, type Report, STAGES, readTeamAddress } from "./address";
import { completionColumns, completionExport, spreadColumns, spreadExport } from "./report-columns";

export function TeamAppraisals() {
  const { can, unitId } = useSession();
  const { params, update, addressOf } = useListParams();
  const seesReports = can("appraisal.view");
  const tab = seesReports ? readTeamAddress(params).tab : "appraisals";
  const orgNodeId = readUnit(params, unitId);
  const addressFor = (value: string) => ({ tab: value === "reports" ? value : null, stage: null, turn: null, report: null, cycle: null });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Team appraisals" />
      {seesReports && (
        <StatusTabs
          label="Team appraisals" value={tab} tabs={[{ value: "appraisals", label: "Appraisals" }, { value: "reports", label: "Reports" }]}
          hrefFor={(value) => addressOf(addressFor(value))} onChange={(value) => update(addressFor(value))}
        />
      )}
      {tab === "appraisals" ? <Appraisals orgNodeId={orgNodeId} /> : <Reports orgNodeId={orgNodeId} />}
    </div>
  );
}

const PERMISSION = "appraisal.view";
const Units = ({ orgNodeId }: { orgNodeId: string | undefined }) => {
  const { update } = useListParams();
  return <UnitFilter permission={PERMISSION} value={orgNodeId} onChange={(unit) => update({ unit })} />;
};
const useCycles = () => useQuery(queries.appraisalCycles()).data?.data ?? [];

const COLUMNS: DataColumn<TeamAppraisal>[] = [
  { id: "person", header: "Name", cell: (item) => item.person.name },
  { id: "place", header: "Department", cell: (item) => (item.unit && item.unit.name !== item.department ? `${item.unit.name}, ${item.department}` : item.department) },
  { id: "cycle", header: "Cycle", cell: (item) => <Whole>{item.cycle}</Whole> },
  { id: "stage", header: "Stage", cell: (item) => STAGE_LABELS[item.stage] },
  { id: "with", header: "With", cell: (item) => (item.waitsOn ? holderText(item).replace(/^you$/, "You") : "Finished") },
  { id: "left", header: "Days left", cell: (item) => item.waitsOn && <Whole>{daysLeft(item.dueDate, todayInLagos())}</Whole> },
  {
    id: "status", header: "Status",
    cell: (item) => <StatusBadge status={!item.waitsOn ? "completed" : item.dueDate < todayInLagos() ? "overdue" : "in_progress"} isYourTurn={item.isYourTurn} />,
  },
];

function Appraisals({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { params, page, update } = useListParams();
  const { stage, turn, cycleId } = readTeamAddress(params);
  const cycles = useCycles();
  const team = useQuery({ ...queries.teamAppraisals({ cycleId, stage, turn, orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <>
      <FilterRow>
        <Units orgNodeId={orgNodeId} />
        <div className="max-sm:col-span-2">
          <FilterSelect label="Cycle" value={cycleId ?? ""} options={[{ value: "", label: "All open cycles" }, ...cycles.map(({ id, name }) => ({ value: id, label: name }))]} onChange={(value) => update({ cycle: value })} />
        </div>
        <FilterSelect label="Stage" value={stage ?? ""} options={[{ value: "", label: "Any stage" }, ...STAGES.map((value) => ({ value, label: STAGE_LABELS[value] }))]} onChange={(value) => update({ stage: value })} />
        <FilterSelect label="Waiting on" value={turn ? "1" : ""} options={[{ value: "", label: "Anyone" }, { value: "1", label: "Me" }]} onChange={(value) => update({ turn: value })} />
      </FilterRow>
      <UnitTable
        permission={PERMISSION} label="Team appraisals" columns={COLUMNS} query={team} rowId={(item) => item.id} rowHref={(item) => `/appraisals/${item.id}`} orgNodeId={orgNodeId}
        empty="Nobody in your team has an appraisal in progress."
        filters={[cycleId && `Cycle: ${cycles.find(({ id }) => id === cycleId)?.name ?? cycleId}`, stage && `Stage: ${STAGE_LABELS[stage]}`, turn && "Waiting on me"]}
        clear={{ cycle: null, stage: null, turn: null }}
      />
    </>
  );
}

function Reports({ orgNodeId }: { orgNodeId: string | undefined }) {
  const cycles = useQuery(queries.appraisalCycles());
  return <QueryView query={cycles} skeleton={<TableSkeleton />}>{({ data }) => <ReportsFor cycles={data} orgNodeId={orgNodeId} />}</QueryView>;
}
function ReportsFor({ cycles, orgNodeId }: { cycles: AppraisalCycleSummary[]; orgNodeId: string | undefined }) {
  const { params, update } = useListParams();
  const { report, cycleId } = readTeamAddress(params);
  // Scores are complete once a cycle has closed, so those reports start there.
  const start = report === "completion" ? cycles.find(({ status }) => status === "open") : cycles.find(({ status }) => status === "closed");
  const chosen = cycles.find(({ id }) => id === cycleId) ?? start ?? cycles[0];
  if (!chosen) return <EmptyState>No cycle has been opened yet.</EmptyState>;
  const props = { cycleId: chosen.id, orgNodeId };
  return (
    <>
      <FilterRow>
        <div className="col-span-2 sm:**:data-[slot=input-group]:w-64">
          <FilterSelect label="Report" value={report} options={(Object.keys(REPORTS) as Report[]).map((value) => ({ value, label: REPORTS[value] }))} onChange={(value) => update({ report: value === "completion" ? null : value })} />
        </div>
        <div className="max-sm:col-span-2">
          <FilterSelect label="Cycle" value={chosen.id} options={cycles.map(({ id, name }) => ({ value: id, label: name }))} onChange={(value) => update({ cycle: value })} />
        </div>
        <Units orgNodeId={orgNodeId} />
      </FilterRow>
      {report !== "completion" && chosen.status === "open" && <p>This cycle is still open. The report counts finished appraisals only.</p>}
      {report === "completion" && <Completion {...props} />}
      {report === "spread" && <Spread {...props} />}
      {report === "kpis" && <Kpis {...props} />}
      {report === "training" && <Training {...props} />}
    </>
  );
}
type ReportProps = { cycleId: string; orgNodeId: string | undefined };

function Completion({ cycleId, orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const query = { cycleId, orgNodeId };
  const rows = useQuery({ ...queries.appraisalCompletion({ ...query, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable<AppraisalCompletion>
      permission={PERMISSION} label={REPORTS.completion} columns={completionColumns(rows.data?.data)} query={rows} rowId={(row) => row.unit.id} orgNodeId={orgNodeId} empty="Nobody is in this cycle."
      exportAs={{ file: "appraisal-completion", ...completionExport, load: (next) => reportCompletion({ ...query, page: next, perPage: 100 }) }}
    />
  );
}
function Spread({ cycleId, orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const query = { cycleId, orgNodeId };
  const rows = useQuery({ ...queries.appraisalSpread({ ...query, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable<RatingSpread>
      permission={PERMISSION} label={REPORTS.spread} columns={spreadColumns(rows.data?.data)} query={rows} rowId={(row) => row.unit.id} orgNodeId={orgNodeId} empty="No appraisal in this cycle is finished yet."
      exportAs={{ file: "ratings-by-unit", ...spreadExport(rows.data?.data), load: (next) => reportSpread({ ...query, page: next, perPage: 100 }) }}
    />
  );
}
const KPI_COLUMNS: DataColumn<KpiAchievement>[] = [
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "kpi", header: "KPI", cell: (row) => row.kpi },
  { id: "people", header: "People", align: "right", cell: (row) => formatNumber(row.people) },
  { id: "percent", header: "Average share of target", align: "right", cell: (row) => `${formatNumber(row.averagePercent)}%` },
];
function Kpis({ cycleId, orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const query = { cycleId, orgNodeId };
  const rows = useQuery({ ...queries.kpiAchievement({ ...query, page }), placeholderData: keepPreviousData });
  return (
    <>
      <p>From the results that managers entered and agreed with each person.</p>
      <UnitTable
        permission={PERMISSION} label={REPORTS.kpis} columns={KPI_COLUMNS} query={rows} rowId={(row) => `${row.unit.id}-${row.kpiId}`} orgNodeId={orgNodeId} empty="No appraisal in this cycle is finished yet."
        exportAs={{ file: "kpi-achievement", headers: ["Unit", "KPI", "People", "Average share of target (%)"], load: (next) => reportKpis({ ...query, page: next, perPage: 100 }), row: (row) => [row.unit.name, row.kpi, row.people, row.averagePercent] }}
      />
    </>
  );
}
const TRAINING_COLUMNS: DataColumn<TrainingNeed>[] = [
  { id: "person", header: "Name", cell: (row) => row.person },
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "need", header: "Training needed", cell: (row) => row.need },
];
function Training({ cycleId, orgNodeId }: ReportProps) {
  const { page } = useListParams();
  const query = { cycleId, orgNodeId };
  const rows = useQuery({ ...queries.trainingNeeds({ ...query, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      permission={PERMISSION} label={REPORTS.training} columns={TRAINING_COLUMNS} query={rows} rowId={(row) => row.id} rowHref={(row) => `/appraisals/${row.id}`} orgNodeId={orgNodeId} empty="No training was recommended in this cycle."
      exportAs={{ file: "training-needs", headers: ["Name", "Unit", "Training needed"], load: (next) => reportTraining({ ...query, page: next, perPage: 100 }), row: (row) => [row.person, row.unit.name, row.need] }}
    />
  );
}
