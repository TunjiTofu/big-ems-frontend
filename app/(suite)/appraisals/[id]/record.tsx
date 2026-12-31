import type { ReactNode } from "react";
import { DetailsList } from "@/components/shared/details-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { AppraisalDetail, AppraisalKpi, AppraisalSheet, Attachment } from "@/lib/api/types";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { DifferenceMark } from "@/modules/appraisals/rating-field";
import { RECOMMENDATION_LABELS, kpiResult, withMeasure } from "@/modules/appraisals/rules";
import { ScoreBreakdown } from "@/modules/appraisals/score-breakdown";

type Appraisal = { appraisal: AppraisalDetail };
type Side = { label: string; sheet: AppraisalSheet };

function sidesOf({ self, managerSheet, agreed }: AppraisalDetail, hideAgreed = false): Side[] {
  return [
    ...(self ? [{ label: "Self-review", sheet: self }] : []),
    ...(managerSheet ? [{ label: "Manager", sheet: managerSheet }] : []),
    ...(agreed && !hideAgreed ? [{ label: "Agreed", sheet: agreed }] : []),
  ];
}

export function FileNames({ files, onRemove }: { files: Attachment[]; onRemove?: (id: string) => void }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {files.map((file) => (
        <li key={file.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
          <span className="min-w-0 break-all">{file.name}</span>
          {onRemove && <Button variant="ghost" aria-label={`Remove ${file.name}`} onClick={() => onRemove(file.id)}>Remove</Button>}
        </li>
      ))}
    </ul>
  );
}

/** The results side by side, then what was written about them. */
export function KpiTable({ kpi, appraisal, hideAgreed }: { kpi: AppraisalKpi; hideAgreed?: boolean } & Appraisal) {
  const sides = sidesOf(appraisal, hideAgreed).flatMap(({ label, sheet }) => {
    const entry = sheet.kpis.find(({ id }) => id === kpi.id);
    return entry ? [{ label, entry, result: kpiResult(kpi, entry.actual, appraisal.rules) }] : [];
  });
  if (sides.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-left tabular-nums sm:max-w-lg">
        <caption className="sr-only">{kpi.name}</caption>
        <thead className="type-small text-muted-foreground">
          <tr><td /><th scope="col" className="py-1 pr-3 text-right font-normal">Result</th><th scope="col" className="py-1 pr-3 text-right font-normal">Of target</th><th scope="col" className="py-1 text-right font-normal">Score</th></tr>
        </thead>
        <tbody className="divide-y border-y">
          {sides.map(({ label, entry, result }) => (
            <tr key={label}>
              <th scope="row" className="py-1.5 pr-3 font-normal">{label}</th>
              <td className="py-1.5 pr-3 text-right">{formatNumber(entry.actual)}{kpi.measure === "%" && "%"}</td>
              <td className="py-1.5 pr-3 text-right">{formatNumber(result.percent)}%</td>
              <td className="py-1.5 text-right font-semibold">{result.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {sides.map(({ label, entry }) => (
        <div key={label} className="flex flex-col gap-1 empty:hidden">
          {entry.evidence && <p className="border-l-2 pl-3 break-words">Evidence: {entry.evidence}</p>}
          {entry.comment && <p className="border-l-2 pl-3 break-words">{label} comment: {entry.comment}</p>}
          {entry.attachments.length > 0 && <FileNames files={entry.attachments} />}
        </div>
      ))}
    </div>
  );
}

const targetText = (kpi: AppraisalKpi) => `${withMeasure(formatNumber(kpi.target), kpi.measure)}${kpi.direction === "lower" ? " or less" : ""}`;

export function GoalsView({ appraisal: { kpis } }: Appraisal) {
  return (
    <SectionCard title="Goals">
      <table className="w-full text-left tabular-nums">
        <thead className="border-b">
          <tr><th scope="col" className="py-2 pr-3 font-medium">KPI</th><th scope="col" className="py-2 pr-3 font-medium">Target</th><th scope="col" className="py-2 text-right font-medium">Weight</th></tr>
        </thead>
        <tbody className="divide-y">
          {kpis.map((kpi) => (
            <tr key={kpi.id}><td className="py-2 pr-3">{kpi.name}</td><td className="py-2 pr-3">{targetText(kpi)}</td><td className="py-2 text-right">{kpi.weight}%</td></tr>
          ))}
        </tbody>
      </table>
    </SectionCard>
  );
}

/** Every review the reader may see, side by side. */
export function ReviewsView({ appraisal }: Appraisal) {
  const sides = sidesOf(appraisal);
  if (sides.length === 0) return null;
  const { kpis, competencies, self, managerSheet, rules } = appraisal;
  return (
    <>
      <SectionCard title="Results against targets">
        <div className="flex flex-col divide-y">
          {kpis.map((kpi) => {
            const scoreIn = (sheet: AppraisalSheet | null) => {
              const entry = sheet?.kpis.find(({ id }) => id === kpi.id);
              return entry && kpiResult(kpi, entry.actual, rules).score;
            };
            return (
              <div key={kpi.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                <Heading name={kpi.name}><DifferenceMark from={scoreIn(self)} to={scoreIn(managerSheet)} /></Heading>
                <p className="tabular-nums">Target: {targetText(kpi)}. Weight: {kpi.weight}%.</p>
                <KpiTable kpi={kpi} appraisal={appraisal} />
              </div>
            );
          })}
        </div>
      </SectionCard>
      <SectionCard title="Competencies">
        <div className="flex flex-col divide-y">
          {competencies.map((competency) => {
            const entryIn = (sheet: AppraisalSheet | null) => sheet?.competencies.find(({ id }) => id === competency.id);
            return (
              <div key={competency.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                <Heading name={competency.name}><DifferenceMark from={entryIn(self)?.rating} to={entryIn(managerSheet)?.rating} /></Heading>
                <dl className="flex flex-col gap-1.5">
                  {sides.map(({ label, sheet }) => {
                    const entry = entryIn(sheet);
                    return entry ? (
                      <div key={label} className="grid gap-x-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd><strong className="tabular-nums">{entry.rating}</strong> {competency.levels[entry.rating - 1]}{entry.comment && <span className="mt-1 block border-l-2 pl-3 break-words">{entry.comment}</span>}</dd>
                      </div>
                    ) : null;
                  })}
                </dl>
              </div>
            );
          })}
        </div>
      </SectionCard>
    </>
  );
}
const Heading = ({ name, children }: { name: string; children: ReactNode }) => <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="font-medium">{name}</h3>{children}</div>;

/** What was agreed at the meeting, how the score was made, and the answer to it. */
export function MeetingView({ appraisal }: Appraisal) {
  const { meeting, response, person, outcome, actions } = appraisal;
  if (!meeting || actions.includes("record_meeting")) return null;
  return (
    <>
      {!outcome && <SectionCard title="Agreed score"><ScoreBreakdown appraisal={appraisal} /></SectionCard>}
      <SectionCard title="Meeting">
        <DetailsList
          rows={[
            ["Held on", formatDate(meeting.heldOn)],
            ["Strengths", meeting.strengths],
            ["Gaps", meeting.gaps],
            ["Development plan", meeting.developmentPlan],
            ["Answer", response && `${person.name} ${response.choice === "acknowledged" ? "acknowledged the scores" : "disagreed"}, ${formatDateTime(response.at)}`],
            ["Comment", response?.comment],
            // Until the outcome, only those who review it get this.
            ["Recommendation", !outcome && appraisal.recommendations && recommendationText(appraisal)],
          ]}
        />
      </SectionCard>
    </>
  );
}
function recommendationText({ recommendations, trainingNeed }: AppraisalDetail): string {
  if (!recommendations?.length) return "None";
  return recommendations.map((item) => (item === "training" && trainingNeed ? `Training: ${trainingNeed}` : RECOMMENDATION_LABELS[item])).join("; ");
}

export function OutcomeCard({ appraisal, isOwn }: Appraisal & { isOwn: boolean }) {
  const { outcome, calibration } = appraisal;
  if (!outcome) return null;
  return (
    <SectionCard title="Outcome">
      <div className="flex flex-col gap-4">
        <div>
          <p className="type-page-title tabular-nums">{formatNumber(outcome.score)} of 5</p>
          <p className="font-medium">{outcome.band}</p>
        </div>
        <DetailsList
          rows={[
            ["Recommendation", recommendationText(appraisal)],
            ["Score change", calibration && `Set to ${formatNumber(calibration.score)} by ${isOwn ? "Group HR" : calibration.by} in calibration, ${formatDateTime(calibration.at)}`],
            ["Reason", calibration?.reason],
          ]}
        />
        <div className="flex flex-col gap-2 border-t pt-4">
          <h3 className="font-medium">How this score was made</h3>
          <ScoreBreakdown appraisal={appraisal} />
        </div>
      </div>
    </SectionCard>
  );
}

export function AppealCard({ appraisal: { appeal } }: Appraisal) {
  if (!appeal) return null;
  return (
    <SectionCard title="Appeal" badge={!appeal.decision && <StatusBadge status="awaiting_approval" />}>
      <DetailsList
        rows={[
          ["Sent", formatDateTime(appeal.at)],
          ["Reason", appeal.reason],
          ["Decision", appeal.decision && (appeal.decision === "keep" ? "The outcome stays" : "The scores are reviewed again")],
          ["Decided by", appeal.by],
          ["Reason for it", appeal.comment],
        ]}
      />
    </SectionCard>
  );
}
