"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DataColumn } from "@/components/shared/data-table";
import { FilterRow, FilterSelect, UnitFilter } from "@/components/shared/list-filters";
import { SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { STATUSES } from "@/components/shared/status";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { useListParams } from "@/hooks/use-list-params";
import { listAway, listLeaveLiability, listLeaveRequests, listLeaveTaken, listTeamBalances } from "@/lib/api/leave";
import { queries, readUnit } from "@/lib/api/queries";
import type { AwayPerson, LeaveBalance, LeaveItem, LeaveLiability, LeaveTaken, TeamLeaveBalance } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange, formatNumber } from "@/lib/format";
import { REPORTS, type Report, TEAM_STATUSES, readTeamAddress } from "./address";

export function TeamLeave() {
  const { unitId } = useSession();
  const { params, update, addressOf } = useListParams();
  const { tab } = readTeamAddress(params);
  const orgNodeId = readUnit(params, unitId);
  const late = useQuery(queries.leaveRequests({ scope: "team", late: true, orgNodeId, page: 1 }));
  const addressFor = (value: string) => ({ tab: value === "requests" ? null : value, status: null, type: null, report: null });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Team leave" />
      <StatusTabs
        label="Team leave"
        value={tab}
        hrefFor={(value) => addressOf(addressFor(value))}
        onChange={(value) => update(addressFor(value))}
        tabs={[{ value: "requests", label: "Requests" }, { value: "balances", label: "Balances" }, { value: "late", label: "Late back", count: late.data?.meta.total }, { value: "reports", label: "Reports" }]}
      />
      {tab === "requests" && <Requests orgNodeId={orgNodeId} />}
      {tab === "balances" && <TeamBalances orgNodeId={orgNodeId} />}
      {tab === "late" && <Late orgNodeId={orgNodeId} />}
      {tab === "reports" && <Reports orgNodeId={orgNodeId} />}
    </div>
  );
}

const Units = ({ orgNodeId }: { orgNodeId: string | undefined }) => {
  const { update } = useListParams();
  return <UnitFilter permission="leave.view" value={orgNodeId} onChange={(unit) => update({ unit })} />;
};

const REQUEST_COLUMNS: DataColumn<LeaveItem>[] = [
  { id: "id", header: "Request", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "person", header: "Name", cell: (item) => item.requester.name },
  { id: "unit", header: "Unit", cell: (item) => item.unit?.name },
  { id: "type", header: "Type", cell: (item) => item.leaveType },
  { id: "dates", header: "Dates", cell: (item) => item.dates && <Whole>{formatDateRange(item.dates.start, item.dates.end)}</Whole> },
  { id: "days", header: "Working days", align: "right", cell: (item) => formatNumber(item.workingDays) },
  { id: "status", header: "Status", cell: (item) => <TurnBadge item={item} /> },
];
function TurnBadge({ item }: { item: LeaveItem }) {
  const { me } = useSession();
  return <StatusBadge status={item.status} isYourTurn={item.steps.some((step) => step.state === "current" && step.person?.id === me.id)} />;
}

function Requests({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { params, page, update } = useListParams();
  const { status, type } = readTeamAddress(params);
  const query = { scope: "team" as const, status, type, orgNodeId };
  const requests = useQuery({ ...queries.leaveRequests({ ...query, page }), placeholderData: keepPreviousData });
  const types = useQuery(queries.leaveForm()).data?.data.types ?? [];
  return (
    <>
      <FilterRow>
        <Units orgNodeId={orgNodeId} />
        <FilterSelect label="Status" value={status ?? ""} options={[{ value: "", label: "Any status" }, ...TEAM_STATUSES.map((value) => ({ value, label: STATUSES[value].label }))]} onChange={(value) => update({ status: value })} />
        <FilterSelect label="Type" value={type ?? ""} options={[{ value: "", label: "All types" }, ...types.map(({ id, name }) => ({ value: id, label: name }))]} onChange={(value) => update({ type: value })} />
      </FilterRow>
      <UnitTable permission="leave.view"
        label="Leave requests" columns={REQUEST_COLUMNS} query={requests} rowId={(item) => item.id} rowHref={(item) => `/leave/${item.id}`} orgNodeId={orgNodeId}
        empty="Nobody has asked for leave yet."
        filters={[status && `Status: ${STATUSES[status].label}`, type && `Type: ${types.find((item) => item.id === type)?.name ?? type}`]}
        clear={{ status: null, type: null }}
        exportAs={{
          file: "leave-requests", headers: ["Request", "Name", "Unit", "Type", "Start", "End", "Working days", "Status"],
          load: (next) => listLeaveRequests({ ...query, page: next, perPage: 100 }),
          row: (item) => [item.id, item.requester.name, item.unit?.name ?? null, item.leaveType, item.dates!.start, item.dates!.end, item.workingDays, STATUSES[item.status].label],
        }}
      />
    </>
  );
}

const left = (balances: LeaveBalance[], typeId: string) => balances.find((balance) => balance.typeId === typeId);
function balanceColumns(rows: TeamLeaveBalance[] | undefined): DataColumn<TeamLeaveBalance>[] {
  return [
    { id: "name", header: "Name", cell: (person) => person.name },
    { id: "place", header: "Department", cell: (person) => (person.department === person.unit ? person.unit : `${person.unit}, ${person.department}`) },
    ...(rows?.[0]?.balances ?? []).map((type): DataColumn<TeamLeaveBalance> => ({
      id: type.typeId, header: `${type.name} left`, align: "right",
      cell: (person) => {
        const balance = left(person.balances, type.typeId);
        return balance && `${formatNumber(balance.remaining)} of ${formatNumber(balance.entitled)}`;
      },
    })),
    { id: "taken", header: "Days taken", align: "right", cell: (person) => formatNumber(person.takenDays) },
  ];
}
const balanceExport = (query: { orgNodeId?: string; noLeave?: true }, rows: TeamLeaveBalance[] | undefined, file: string) => {
  const types = rows?.[0]?.balances ?? [];
  return {
    file, headers: ["Name", "Unit", "Department", ...types.map((type) => `${type.name} left`), "Days taken"],
    load: (page: number) => listTeamBalances({ ...query, page, perPage: 100 }),
    row: (person: TeamLeaveBalance) => [person.name, person.unit, person.department, ...types.map((type) => left(person.balances, type.typeId)?.remaining ?? null), person.takenDays],
  };
};

function TeamBalances({ orgNodeId, noLeave }: { orgNodeId: string | undefined; noLeave?: true }) {
  const { page } = useListParams();
  const query = { orgNodeId, noLeave };
  const balances = useQuery({ ...queries.teamBalances({ ...query, page }), placeholderData: keepPreviousData });
  const rows = balances.data?.data;
  return (
    <>
      {!noLeave && <FilterRow><Units orgNodeId={orgNodeId} /></FilterRow>}
      {rows?.[0]?.balances.some((balance) => balance.sample) && <p className="flex flex-wrap items-center gap-2 text-muted-foreground"><SampleTag /> Yearly days are samples until Group HR sets them.</p>}
      <UnitTable permission="leave.view"
        label={noLeave ? REPORTS.none : "Leave balances"} columns={balanceColumns(rows)} query={balances} rowId={(person) => person.id} rowHref={(person) => `/staff/${person.id}?tab=leave`} orgNodeId={orgNodeId}
        empty={noLeave ? "Everyone has taken some leave." : "There is nobody here yet."}
        exportAs={balanceExport(query, rows, noLeave ? "no-leave-taken" : "leave-balances")}
      />
    </>
  );
}

const LATE_COLUMNS: DataColumn<LeaveItem>[] = [
  { id: "id", header: "Request", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "person", header: "Name", cell: (item) => item.requester.name },
  { id: "unit", header: "Unit", cell: (item) => item.unit?.name },
  { id: "expected", header: "Expected back", cell: (item) => item.resumption && formatDate(item.resumption.expectedOn) },
  { id: "late", header: "Working days late", align: "right", cell: (item) => formatNumber(item.resumption?.lateDays ?? 0) },
  { id: "status", header: "Status", cell: () => <StatusBadge status="overdue" /> },
];

function Late({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { page } = useListParams();
  const late = useQuery({ ...queries.leaveRequests({ scope: "team", late: true, orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <>
      <p>These people were expected back, and nobody has confirmed their return. Open a request to confirm it.</p>
      <FilterRow><Units orgNodeId={orgNodeId} /></FilterRow>
      <UnitTable permission="leave.view" label="Late back from leave" columns={LATE_COLUMNS} query={late} rowId={(item) => item.id} rowHref={(item) => `/leave/${item.id}`} orgNodeId={orgNodeId} empty="Nobody is late back from leave." />
    </>
  );
}

function Reports({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { params, update } = useListParams();
  const { report } = readTeamAddress(params);
  return (
    <>
      <FilterRow>
        <div className="col-span-2 sm:**:data-[slot=input-group]:w-80">
          <FilterSelect label="Report" value={report} options={(Object.keys(REPORTS) as Report[]).map((value) => ({ value, label: REPORTS[value] }))} onChange={(value) => update({ report: value === "taken" ? null : value })} />
        </div>
        <Units orgNodeId={orgNodeId} />
      </FilterRow>
      {report === "taken" && <Taken orgNodeId={orgNodeId} />}
      {report === "upcoming" && <Upcoming orgNodeId={orgNodeId} />}
      {report === "none" && <TeamBalances orgNodeId={orgNodeId} noLeave />}
      {report === "liability" && <Liability orgNodeId={orgNodeId} />}
    </>
  );
}

const TAKEN_COLUMNS: DataColumn<LeaveTaken>[] = [
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "type", header: "Type", cell: (row) => row.leaveType },
  { id: "requests", header: "Requests", align: "right", cell: (row) => formatNumber(row.requests) },
  { id: "days", header: "Working days", align: "right", cell: (row) => formatNumber(row.days) },
];
function Taken({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { page } = useListParams();
  const taken = useQuery({ ...queries.leaveTaken({ orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable permission="leave.view"
      label={REPORTS.taken} columns={TAKEN_COLUMNS} query={taken} rowId={(row) => `${row.unit.id}-${row.typeId}`} orgNodeId={orgNodeId} empty="No leave has been approved yet."
      exportAs={{ file: "leave-taken", headers: ["Unit", "Type", "Requests", "Working days"], load: (next) => listLeaveTaken({ orgNodeId, page: next, perPage: 100 }), row: (row) => [row.unit.name, row.leaveType, row.requests, row.days] }}
    />
  );
}

const AWAY_COLUMNS: DataColumn<AwayPerson>[] = [
  { id: "name", header: "Name", cell: (person) => person.name },
  { id: "unit", header: "Department", cell: (person) => person.unit },
  { id: "dates", header: "Dates", cell: (person) => <Whole>{formatDateRange(person.start, person.end)}</Whole> },
];
function Upcoming({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { page } = useListParams();
  const from = todayInLagos();
  const query = { from, to: addDays(from, 30), orgNodeId };
  const away = useQuery({ ...queries.upcomingAway({ ...query, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable permission="leave.view"
      label={REPORTS.upcoming} columns={AWAY_COLUMNS} query={away} rowId={(person) => `${person.id}-${person.start}`} orgNodeId={orgNodeId} empty="Nobody is away in the next 30 days."
      exportAs={{ file: "upcoming-absences", headers: ["Name", "Department", "Start", "End"], load: (next) => listAway({ ...query, page: next, perPage: 100 }), row: (person) => [person.name, person.unit, person.start, person.end] }}
    />
  );
}

const LIABILITY_COLUMNS: DataColumn<LeaveLiability>[] = [
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "people", header: "People", align: "right", cell: (row) => formatNumber(row.people) },
  { id: "days", header: "Unused annual days", align: "right", cell: (row) => formatNumber(row.days) },
];
function Liability({ orgNodeId }: { orgNodeId: string | undefined }) {
  const { page } = useListParams();
  const liability = useQuery({ ...queries.leaveLiability({ orgNodeId, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable permission="leave.view"
      label={REPORTS.liability} columns={LIABILITY_COLUMNS} query={liability} rowId={(row) => row.unit.id} orgNodeId={orgNodeId} empty="There is nobody here yet."
      exportAs={{ file: "unused-annual-leave", headers: ["Unit", "People", "Unused annual days"], load: (next) => listLeaveLiability({ orgNodeId, page: next, perPage: 100 }), row: (row) => [row.unit.name, row.people, row.days] }}
    />
  );
}
