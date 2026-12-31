import type { DataColumn } from "@/components/shared/data-table";
import type { AppraisalCompletion, RatingSpread } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { STAGE_LABELS } from "@/modules/appraisals/rules";
import { STAGES } from "./address";

const waiting = STAGES.filter((stage) => stage !== "outcome");
const share = (count: number, people: number) => `${formatNumber(count)} (${people === 0 ? 0 : Math.round((count / people) * 100)}%)`;

/** Shows a column for each stage that somebody is in. */
export const completionColumns = (rows: AppraisalCompletion[] | undefined): DataColumn<AppraisalCompletion>[] => [
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "people", header: "People", align: "right", cell: (row) => formatNumber(row.people) },
  { id: "finished", header: "Finished", align: "right", cell: (row) => share(row.finished, row.people) },
  { id: "overdue", header: "Overdue", align: "right", cell: (row) => formatNumber(row.overdue) },
  ...waiting.filter((stage) => rows?.some((row) => row.stages[stage])).map((stage): DataColumn<AppraisalCompletion> => ({ id: stage, header: STAGE_LABELS[stage], align: "right", cell: (row) => formatNumber(row.stages[stage] ?? 0) })),
];
export const completionExport = {
  headers: ["Unit", "People", "Finished", "Overdue", ...waiting.map((stage) => STAGE_LABELS[stage])],
  row: (row: AppraisalCompletion) => [row.unit.name, row.people, row.finished, row.overdue, ...waiting.map((stage) => row.stages[stage] ?? 0)],
};

const bandsOf = (rows: RatingSpread[] | undefined) => rows?.[0]?.bands.map(({ label }) => label) ?? [];
const countIn = (row: RatingSpread, label: string) => row.bands.find((band) => band.label === label)?.count ?? 0;
export const spreadColumns = (rows: RatingSpread[] | undefined): DataColumn<RatingSpread>[] => [
  { id: "unit", header: "Unit", cell: (row) => row.unit.name },
  { id: "people", header: "People", align: "right", cell: (row) => formatNumber(row.people) },
  { id: "average", header: "Average", align: "right", cell: (row) => formatNumber(row.average) },
  ...bandsOf(rows).map((label): DataColumn<RatingSpread> => ({ id: label, header: label, align: "right", cell: (row) => share(countIn(row, label), row.people) })),
];
export const spreadExport = (rows: RatingSpread[] | undefined) => ({
  headers: ["Unit", "People", "Average", ...bandsOf(rows)],
  row: (row: RatingSpread) => [row.unit.name, row.people, row.average, ...bandsOf(rows).map((label) => countIn(row, label))],
});
