import type { AppraisalDetail } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { finalScore } from "./rules";

const Line = ({ label, sum, value, isTotal }: { label: string; sum?: string; value: string; isTotal?: boolean }) => (
  <div className={isTotal ? "flex items-baseline justify-between gap-4 border-t pt-2 font-semibold" : "flex items-baseline justify-between gap-4"}>
    <dt>{label}{sum && <span className="block text-muted-foreground tabular-nums sm:inline"> {sum}</span>}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);
const part = (score: number, weight: number) => formatNumber(Math.round(score * weight) / 100);

/** Shows how a score was made, from each result to the total. */
export function ScoreBreakdown({ appraisal }: { appraisal: Pick<AppraisalDetail, "kpis" | "agreed" | "rules" | "quarters" | "calibration" | "outcome"> }) {
  const { kpis, agreed, rules, quarters, calibration } = appraisal;
  const made = agreed && finalScore(kpis, agreed, rules, quarters.map(({ score }) => score));
  if (!made) return null;
  const { split, annualSplit } = rules;
  const isAnnual = made.quarterAverage !== null;
  return (
    <div className="flex flex-col gap-4">
      <div role="region" aria-label="KPI scores" tabIndex={0} className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="border-b">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">KPI</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">Of target</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">Score</th>
              <th scope="col" className="py-2 text-right font-medium">Weight</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {made.kpis.map((kpi) => (
              <tr key={kpi.id}>
                <td className="py-2 pr-3">{kpi.name}</td>
                <td className="py-2 pr-3 text-right">{formatNumber(kpi.percent)}%</td>
                <td className="py-2 pr-3 text-right">{kpi.score}</td>
                <td className="py-2 text-right">{kpi.weight}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="flex flex-col gap-2">
        <Line label="KPIs" sum={`${formatNumber(made.kpi)} × ${split.kpi}%`} value={part(made.kpi, split.kpi)} />
        <Line label="Competencies" sum={`${formatNumber(made.competency)} × ${split.competency}%`} value={part(made.competency, split.competency)} />
        <Line label={isAnnual ? "This review" : "Agreed score"} value={formatNumber(made.overall)} isTotal />
        {isAnnual && (
          <>
            <Line label="Average of the quarters" sum={`${formatNumber(made.quarterAverage!)} × ${annualSplit.quarters}%`} value={part(made.quarterAverage!, annualSplit.quarters)} />
            <Line label="This review" sum={`${formatNumber(made.overall)} × ${annualSplit.review}%`} value={part(made.overall, annualSplit.review)} />
            <Line label="Agreed score" value={formatNumber(made.final)} isTotal />
          </>
        )}
        {calibration && <Line label="Score after calibration" value={formatNumber(calibration.score)} isTotal />}
      </dl>
      {isAnnual && <p className="text-muted-foreground tabular-nums">Quarters: {quarters.map(({ cycle, score }) => `${cycle}: ${formatNumber(score)}`).join("; ")}.</p>}
      <p className="type-small text-muted-foreground">Each KPI score comes from the share of its target that was reached. Scores run from 1 to 5.</p>
    </div>
  );
}
