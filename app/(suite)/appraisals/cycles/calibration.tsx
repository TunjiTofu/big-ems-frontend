"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { FormDialog, LongTextField, TextField } from "@/components/shared/form-parts";
import { FilterRow, UnitFilter, usePlaces } from "@/components/shared/list-filters";
import { QueryView } from "@/components/shared/query-view";
import { TableSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { useSubmit } from "@/hooks/use-submit";
import { calibrateScore, releaseCalibration } from "@/lib/api/appraisals";
import { queries, readUnit } from "@/lib/api/queries";
import type { AppraisalCycleSummary, CalibrationRow } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { parseAmount } from "@/modules/appraisals/rules";
import { spreadColumns } from "../team/report-columns";

const still = { isLoading: false, error: null, onRetry: () => undefined, sort: null, onSortChange: () => undefined } as const;
const people = (count: number) => `${formatNumber(count)} ${count === 1 ? "person" : "people"}`;

/** Group HR compares how units rate, changes single scores with a reason, then gives everyone their outcome. */
export function Calibration({ cycle, onMessage }: { cycle: AppraisalCycleSummary; onMessage: (message: string) => void }) {
  const { can, unitId } = useSession();
  const queryClient = useQueryClient();
  const { params, page, update } = useListParams();
  const { nameOf } = usePlaces("appraisal.view");
  const orgNodeId = readUnit(params, unitId);
  const calibration = useQuery({ ...queries.calibration(cycle.id, { orgNodeId, page }), placeholderData: keepPreviousData });
  const [changing, setChanging] = useState<CalibrationRow | null>(null);
  const [isReleasing, setIsReleasing] = useState(false);
  const canChange = can("appraisal.settings.edit") && cycle.status === "open";
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["appraisals"] });

  const columns: DataColumn<CalibrationRow>[] = [
    { id: "person", header: "Name", cell: (row) => row.person },
    { id: "unit", header: "Unit", cell: (row) => row.unit.name },
    { id: "manager", header: "Rated by", cell: (row) => row.manager },
    { id: "agreed", header: "Agreed score", align: "right", cell: (row) => formatNumber(row.agreedScore) },
    { id: "score", header: "Score now", align: "right", cell: (row) => <strong>{formatNumber(row.score)}</strong> },
    { id: "band", header: "Band", cell: (row) => <span className="whitespace-nowrap">{row.band}</span> },
    { id: "reason", header: "Reason for change", cell: (row) => row.change?.reason ?? "Not changed" },
    ...(canChange ? [{
      id: "change", header: "Change",
      // Above the link that covers the row.
      cell: (row) => <Button variant="outline" className="relative z-10" aria-label={`Change the score of ${row.person}`} onClick={() => setChanging(row)}>Change</Button>,
    } satisfies DataColumn<CalibrationRow>] : []),
  ];

  return (
    <QueryView query={calibration} skeleton={<TableSkeleton columnCount={6} />}>
      {({ data, meta }) => (
        <div className="flex flex-col gap-6">
          <section aria-label="Ratings by unit" className="flex flex-col gap-3">
            <h2 className="type-section-title">Ratings by unit</h2>
            <p className="max-w-prose">Compare how units rate. A unit far above or below the others may have a lenient or a harsh manager.{data.notReady > 0 && ` ${people(data.notReady)} ${data.notReady === 1 ? "has" : "have"} not reached calibration yet and ${data.notReady === 1 ? "is" : "are"} not counted.`}</p>
            <DataTable {...still} label="Ratings by unit" columns={spreadColumns(data.spread)} rows={data.spread} meta={undefined} rowId={(row) => row.unit.id} onPageChange={() => undefined} empty="Nobody has reached calibration yet." />
          </section>
          <section aria-label="Scores in calibration" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="type-section-title">Scores in calibration</h2>
              {canChange && data.waiting > 0 && <Button onClick={() => setIsReleasing(true)}>Finish calibration</Button>}
            </div>
            <FilterRow><UnitFilter permission="appraisal.view" value={orgNodeId} onChange={(unit) => update({ unit })} /></FilterRow>
            <DataTable
              {...still} label="Scores in calibration" columns={columns} rows={data.rows} meta={meta} rowId={(row) => row.id} rowHref={(row) => `/appraisals/${row.id}`}
              isRefreshing={calibration.isPlaceholderData} onPageChange={(next) => update({ page: next > 1 ? next : null })} empty="Nobody is in calibration."
              activeFilters={orgNodeId ? [`Unit: ${nameOf(orgNodeId)}`] : []} onClearFilters={() => update({ unit: unitId ? "all" : null })}
            />
          </section>
          {changing && (
            <ChangeDialog
              row={changing} onClose={() => setChanging(null)}
              onDone={async (message) => {
                await refresh();
                setChanging(null);
                onMessage(message);
              }}
            />
          )}
          <ConfirmDialog
            open={isReleasing} onOpenChange={setIsReleasing} title={`Finish calibration for ${people(data.waiting)}?`} confirmLabel="Finish calibration" cancelLabel="Keep calibrating"
            onConfirm={async () => {
              const { data: { released } } = await releaseCalibration(cycle.id);
              await refresh();
              onMessage(`Calibration is finished. ${people(released)} can see their outcome.`);
            }}
          >
            They see their final score, their band and the reason for any change.{data.notReady > 0 && ` ${people(data.notReady)} ${data.notReady === 1 ? "is" : "are"} still at an earlier stage and can be calibrated later.`} You cannot change these scores after this.
          </ConfirmDialog>
        </div>
      )}
    </QueryView>
  );
}

const changeSchema = z.object({
  score: z.string().trim().refine((value) => (parseAmount(value) ?? 0) >= 1 && parseAmount(value)! <= 5, "Enter a score from 1 to 5, for example 3.5."),
  reason: z.string().trim().min(1, "Write why the score changes.").max(2000, "Shorten this to 2,000 characters or fewer."),
});
function ChangeDialog({ row, onClose, onDone }: { row: CalibrationRow; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  const form = useForm<z.infer<typeof changeSchema>>({
    resolver: zodResolver(changeSchema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { score: String(row.score), reason: row.change?.reason ?? "" },
  });
  const { submit, ...state } = useSubmit(form, async ({ score, reason }) => {
    await calibrateScore(row.id, { score: parseAmount(score)!, reason });
    await onDone(`The score of ${row.person} is now ${formatNumber(parseAmount(score)!)}.`);
  });
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} title={`Change the score of ${row.person}`} description={`The agreed score is ${formatNumber(row.agreedScore)}. The agreed ratings stay as they are.`} submitLabel="Change score" busyLabel="Saving…" onSubmit={submit} {...state}>
      <TextField form={form} name="score" label="New score" hint="From 1 to 5" inputMode="decimal" maxLength={4} />
      <LongTextField form={form} name="reason" label="Reason" hint={`${row.person} reads this with the outcome.`} />
    </FormDialog>
  );
}
