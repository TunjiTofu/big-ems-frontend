"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { EmptyState, TableSkeleton } from "@/components/shared/states";
import { StatusTabs } from "@/components/shared/status-tabs";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import type { AppraisalLibrary, Competency, Kpi, RoleTemplate } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { CATEGORY_LABELS } from "@/modules/appraisals/rules";
import { CompetencyForm, KpiForm, TemplateForm } from "./library-forms";
import { ScoringForms } from "./scoring-forms";

const TABS = [{ value: "kpis", label: "KPIs" }, { value: "templates", label: "Role templates" }, { value: "competencies", label: "Competencies" }, { value: "scoring", label: "Scoring" }];

export function KpiLibrary() {
  const { can } = useSession();
  const { params, update, addressOf } = useListParams();
  const tab = TABS.find(({ value }) => value === params.get("tab"))?.value ?? "kpis";
  const open = params.get("open");
  const canManage = can("appraisal.settings.edit");
  const library = useQuery(queries.appraisalLibrary());
  const addressFor = (value: string) => ({ tab: value === "kpis" ? null : value, open: null });
  const addLabel = tab === "kpis" ? "Add KPI" : tab === "competencies" ? "Add competency" : null;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="KPI library"
        description="Changes here apply to the cycles you open next. Open cycles keep what they started with."
        primaryAction={canManage && addLabel && !open && <Link href={addressOf({ open: "new" })} className={buttonVariants()}>{addLabel}</Link>}
      />
      {!canManage && <p>You can view this library. Only Group HR can change it.</p>}
      <StatusTabs label="KPI library" value={tab} tabs={TABS} hrefFor={(value) => addressOf(addressFor(value))} onChange={(value) => update(addressFor(value))} />
      {tab === "scoring" ? (
        <ScoringForms />
      ) : (
        <QueryView query={library} skeleton={<TableSkeleton />}>
          {({ data }) => (open ? <Opened key={open} library={data} tab={tab} id={open} onClose={() => update({ open: null })} /> : <List library={data} tab={tab} linkTo={(id) => addressOf({ open: id })} />)}
        </QueryView>
      )}
    </div>
  );
}

function Opened({ library, tab, id, onClose }: { library: AppraisalLibrary; tab: string; id: string; onClose: () => void }) {
  const { can } = useSession();
  const item = [...(tab === "kpis" ? library.kpis : tab === "templates" ? library.templates : library.competencies)].find((candidate) => candidate.id === id);
  const isNew = id === "new" && tab !== "templates" && can("appraisal.settings.edit");
  if (!item && !isNew) return <EmptyState action={{ label: "Back to the list", onClick: onClose }}>We could not find this in the library.</EmptyState>;
  return (
    <div className="flex max-w-[720px] flex-col gap-3">
      <button type="button" onClick={onClose} className="min-h-11 w-fit rounded-sm text-primary hover:underline focus-visible:outline-2 sm:min-h-6">Back to the list</button>
      {tab === "kpis" && <KpiForm kpi={(item as Kpi | undefined) ?? null} onAdded={onClose} />}
      {tab === "templates" && <TemplateForm template={item as RoleTemplate} library={library} />}
      {tab === "competencies" && <CompetencyForm competency={(item as Competency | undefined) ?? null} onAdded={onClose} />}
    </div>
  );
}

const confirmed = <T extends { sample: boolean }>(): DataColumn<T> => ({ id: "sample", header: "Confirmed", cell: ({ sample }) => (sample ? <SampleTag /> : "Yes") });
const KPI_COLUMNS: DataColumn<Kpi>[] = [
  { id: "name", header: "KPI", cell: (kpi) => kpi.name },
  { id: "measure", header: "Counted in", cell: (kpi) => kpi.measure },
  { id: "direction", header: "Better when", cell: (kpi) => (kpi.direction === "higher" ? "Higher" : "Lower") },
  { id: "active", header: "In use", cell: (kpi) => (kpi.active ? "Yes" : "No") },
  confirmed(),
];
const templateColumns = (kpis: Kpi[]): DataColumn<RoleTemplate>[] => [
  { id: "name", header: "Role template", cell: (template) => template.name },
  { id: "kpis", header: "KPIs and weights", cell: (template) => template.kpis.map(({ kpiId, weight }) => `${kpis.find(({ id }) => id === kpiId)?.name} ${formatNumber(weight)}%`).join(", ") },
  confirmed(),
];
const COMPETENCY_COLUMNS: DataColumn<Competency>[] = [
  { id: "name", header: "Competency", cell: (competency) => competency.name },
  { id: "categories", header: "Used for", cell: (competency) => competency.categories.map((category) => CATEGORY_LABELS[category]).join(", ") },
  confirmed(),
];

function List({ library, tab, linkTo }: { library: AppraisalLibrary; tab: string; linkTo: (id: string) => string }) {
  const common = {
    meta: undefined, rowId: (row: { id: string }) => row.id, rowHref: (row: { id: string }) => linkTo(row.id), isLoading: false, error: null,
    onRetry: () => undefined, sort: null, onSortChange: () => undefined, onPageChange: () => undefined, empty: "Nothing has been added yet.",
  };
  if (tab === "templates") return <DataTable {...common} label="Role templates" columns={templateColumns(library.kpis)} rows={library.templates} />;
  if (tab === "competencies") return <DataTable {...common} label="Competencies" columns={COMPETENCY_COLUMNS} rows={library.competencies} />;
  return <DataTable {...common} label="KPIs" columns={KPI_COLUMNS} rows={library.kpis} />;
}
