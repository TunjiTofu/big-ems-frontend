"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { FormDialog, SelectField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { EmptyState, TableSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { useSubmit } from "@/hooks/use-submit";
import { closeAppraisalCycle, openAppraisalCycle, reportCompletion } from "@/lib/api/appraisals";
import { queries } from "@/lib/api/queries";
import type { AppraisalCompletion, AppraisalCycleSummary } from "@/lib/api/types";
import { formatDateRange, formatNumber } from "@/lib/format";
import { completionColumns, completionExport } from "../team/report-columns";
import { Calibration } from "./calibration";

export function AppraisalCycles() {
  const { params } = useListParams();
  const cycles = useQuery(queries.appraisalCycles());
  const id = params.get("cycle");
  return (
    <QueryView query={cycles} skeleton={<TableSkeleton />}>
      {({ data }) => {
        if (!id) return <CycleList cycles={data} />;
        const cycle = data.find((item) => item.id === id);
        return cycle ? <Cycle key={id} cycle={cycle} /> : <EmptyState action={{ label: "See all cycles", href: "/appraisals/cycles" }}>We could not find this cycle.</EmptyState>;
      }}
    </QueryView>
  );
}

const COLUMNS: DataColumn<AppraisalCycleSummary>[] = [
  { id: "name", header: "Cycle", cell: (cycle) => cycle.name },
  { id: "period", header: "Period", cell: (cycle) => formatDateRange(cycle.start, cycle.end) },
  { id: "finished", header: "Finished", align: "right", cell: (cycle) => `${formatNumber(cycle.finished)} of ${formatNumber(cycle.people)}` },
  { id: "overdue", header: "Overdue", align: "right", cell: (cycle) => formatNumber(cycle.overdue) },
  { id: "status", header: "Status", cell: (cycle) => <StatusBadge status={cycle.status} /> },
];

function CycleList({ cycles }: { cycles: AppraisalCycleSummary[] }) {
  const { can } = useSession();
  const [isOpening, setIsOpening] = useState(false);
  const [message, setMessage] = useState<ReactNode>(null);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Appraisal cycles" primaryAction={can("appraisal.settings.edit") && <Button onClick={() => setIsOpening(true)}>Open a cycle</Button>} />
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      <DataTable
        label="Appraisal cycles" columns={COLUMNS} rows={cycles} meta={undefined} rowId={(cycle) => cycle.id} rowHref={(cycle) => `/appraisals/cycles?cycle=${cycle.id}`}
        isLoading={false} error={null} onRetry={() => undefined} sort={null} onSortChange={() => undefined} onPageChange={() => undefined} empty="No cycle has been opened yet."
      />
      {isOpening && <OpenCycleDialog onClose={() => setIsOpening(false)} onDone={setMessage} />}
    </div>
  );
}

const openSchema = z.object({ type: z.enum(["quarterly", "annual"]), quarter: z.string(), year: z.string().min(1, "Choose a year.") })
  .refine(({ type, quarter }) => type === "annual" || quarter !== "", { path: ["quarter"], message: "Choose a quarter." });

function OpenCycleDialog({ onClose, onDone }: { onClose: () => void; onDone: (message: ReactNode) => void }) {
  const queryClient = useQueryClient();
  const info = useQuery(queries.cycleOpening()).data?.data;
  const form = useForm<z.infer<typeof openSchema>>({ resolver: zodResolver(openSchema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { type: "quarterly", quarter: "", year: "" } });
  const type = useWatch({ control: form.control, name: "type" });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await openAppraisalCycle({ type: values.type, year: Number(values.year), quarter: values.type === "annual" ? null : Number(values.quarter) });
    await queryClient.invalidateQueries({ queryKey: ["appraisals"] });
    onDone(
      <>
        <p>{data.cycle.name} is open for {formatNumber(data.included)} people. They have been told to set their goals.</p>
        {data.leftOut.length > 0 && <p>Left out: {data.leftOut.map(({ name, reason }) => `${name} (${reason.toLowerCase()})`).join("; ")}.</p>}
      </>,
    );
    onClose();
  });
  const years = info ? [info.year - 1, info.year, info.year + 1].map((year) => ({ value: String(year), label: String(year) })) : [];
  return (
    <FormDialog
      open onOpenChange={(open) => !open && onClose()} title="Open an appraisal cycle"
      description={`Everyone with a manager gets an appraisal${info ? ` (up to ${formatNumber(info.people)} people)` : ""}. It uses the KPIs, weights and scoring in the KPI library as they are now.`}
      submitLabel="Open cycle" busyLabel="Opening…" onSubmit={submit} {...state}
    >
      <SelectField form={form} name="type" label="Type" options={[{ value: "quarterly", label: "Quarterly" }, { value: "annual", label: "Annual, with calibration" }]} />
      {type === "quarterly" && <SelectField form={form} name="quarter" label="Quarter" options={[1, 2, 3, 4].map((quarter) => ({ value: String(quarter), label: `Quarter ${quarter}` }))} />}
      <SelectField form={form} name="year" label="Year" options={years} />
    </FormDialog>
  );
}

function Cycle({ cycle }: { cycle: AppraisalCycleSummary }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const { params, update, addressOf } = useListParams();
  const [isClosing, setIsClosing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const tab = cycle.type === "annual" && params.get("tab") === "calibration" ? "calibration" : "completion";
  const addressFor = (value: string) => ({ tab: value === "completion" ? null : value, unit: null });
  const unfinished = cycle.people - cycle.finished;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={cycle.name}
        back={{ href: "/appraisals/cycles", label: "Appraisal cycles" }}
        status={<StatusBadge status={cycle.status} />}
        description={`${formatDateRange(cycle.start, cycle.end)} · ${formatNumber(cycle.finished)} of ${formatNumber(cycle.people)} finished`}
        menu={can("appraisal.settings.edit") && cycle.status === "open" ? [{ label: "Close cycle", destructive: true, onSelect: () => setIsClosing(true) }] : []}
      />
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      {cycle.openAppeals > 0 && <Notice tone="warning">{formatNumber(cycle.openAppeals)} {cycle.openAppeals === 1 ? "appeal is" : "appeals are"} still open. The cycle can close once {cycle.openAppeals === 1 ? "it is" : "they are"} decided.</Notice>}
      {cycle.type === "annual" && (
        <StatusTabs
          label={cycle.name} value={tab} tabs={[{ value: "completion", label: "Completion" }, { value: "calibration", label: "Calibration" }]}
          hrefFor={(value) => addressOf(addressFor(value))} onChange={(value) => update(addressFor(value))}
        />
      )}
      {tab === "completion" ? <Completion cycleId={cycle.id} /> : <Calibration cycle={cycle} onMessage={setMessage} />}
      <ConfirmDialog
        open={isClosing} onOpenChange={setIsClosing} title={`Close ${cycle.name}?`} confirmLabel="Close cycle" cancelLabel="Keep it open"
        onConfirm={async () => {
          await closeAppraisalCycle(cycle.id);
          await queryClient.invalidateQueries({ queryKey: ["appraisals"] });
          setMessage(`${cycle.name} is closed.`);
        }}
      >
        {unfinished > 0 ? `${formatNumber(unfinished)} ${unfinished === 1 ? "appraisal is" : "appraisals are"} not finished and will stay without a score. ` : "Every appraisal is finished. "}
        Nobody can change scores or appeal after this. It cannot be undone.
      </ConfirmDialog>
    </div>
  );
}

function Completion({ cycleId }: { cycleId: string }) {
  const { page } = useListParams();
  const rows = useQuery({ ...queries.appraisalCompletion({ cycleId, page }), placeholderData: keepPreviousData });
  return (
    <UnitTable<AppraisalCompletion>
      permission="appraisal.view" label="Completion by unit" columns={completionColumns(rows.data?.data)} query={rows} rowId={(row) => row.unit.id}
      rowHref={(row) => `/appraisals/team?cycle=${cycleId}&unit=${row.unit.id}`} orgNodeId={undefined} empty="Nobody is in this cycle."
      exportAs={{ file: "appraisal-completion", ...completionExport, load: (next) => reportCompletion({ cycleId, page: next, perPage: 100 }) }}
    />
  );
}
