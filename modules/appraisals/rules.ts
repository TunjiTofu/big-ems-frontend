import type {
  AppraisalCycleType, AppraisalKpi, AppraisalRules, AppraisalSheet, AppraisalStage, KpiDirection, Recommendation, StaffCategory,
} from "@/lib/api/types";
import { competencyScore, kpiScore, overallScore, roundScore } from "./scoring";

export const STAGE_LABELS: Record<AppraisalStage, string> = {
  goals: "Goals",
  self_review: "Self-review",
  manager_review: "Manager review",
  meeting: "Meeting",
  second_level_review: "Second-level review",
  calibration: "Calibration",
  outcome: "Outcome",
};
const ALL_STAGES = Object.keys(STAGE_LABELS) as AppraisalStage[];
/** Only annual appraisals are calibrated. */
export const stagesFor = (type: AppraisalCycleType): AppraisalStage[] => ALL_STAGES.filter((stage) => type === "annual" || stage !== "calibration");

export const CATEGORY_LABELS: Record<StaffCategory, string> = { frontline: "Frontline staff", supervisor: "Supervisors", manager: "Managers" };
export const RECOMMENDATION_LABELS: Record<Recommendation, string> = {
  increment: "Increment", promotion: "Promotion", training: "Training", improvement_plan: "Improvement plan",
};
export const RECOMMENDATIONS = Object.keys(RECOMMENDATION_LABELS) as Recommendation[];

/** Two ratings this far apart are marked for the meeting. */
export const LARGE_DIFFERENCE = 2;

/** How much of the target was achieved. Where less is better, a result under the target counts as more than 100%. */
export function percentOfTarget(actual: number, target: number, direction: KpiDirection): number {
  if (target <= 0) throw new RangeError("A target must be above zero.");
  if (direction === "higher") return Math.round((actual / target) * 100);
  return actual <= 0 ? 200 : Math.min(200, Math.round((target / actual) * 100));
}

/** The highest step the percentage reaches. */
export function scoreForPercent(percent: number, conversion: AppraisalRules["kpiConversion"]): number {
  const reached = conversion.filter((step) => percent >= step.fromPercent);
  return reached.length > 0 ? Math.max(...reached.map((step) => step.score)) : 1;
}

export function bandFor(score: number, bands: AppraisalRules["ratingBands"]): string {
  const sorted = [...bands].sort((a, b) => b.from - a.from);
  return (sorted.find((band) => score >= band.from) ?? sorted.at(-1))?.label ?? "No band";
}

export type KpiResult = AppraisalKpi & { actual: number; percent: number; score: number };
export type SheetScore = { kpis: KpiResult[]; kpi: number; competency: number; overall: number };

type Entries = { kpis: { id: string; actual: number | null }[]; competencies: { id: string; rating: number | null }[] };

export function kpiResult(kpi: AppraisalKpi, actual: number, rules: AppraisalRules): KpiResult {
  const percent = percentOfTarget(actual, kpi.target, kpi.direction);
  return { ...kpi, actual, percent, score: scoreForPercent(percent, rules.kpiConversion) };
}

/** Every step from results and ratings to the score. Null while something is missing. */
export function scoreSheet(kpis: AppraisalKpi[], sheet: Entries, rules: AppraisalRules): SheetScore | null {
  const results: KpiResult[] = [];
  for (const kpi of kpis) {
    const actual = sheet.kpis.find((entry) => entry.id === kpi.id)?.actual;
    if (actual === null || actual === undefined) return null;
    results.push(kpiResult(kpi, actual, rules));
  }
  const ratings = sheet.competencies.map((entry) => entry.rating);
  if (ratings.length === 0 || ratings.some((rating) => !rating)) return null;
  const kpi = kpiScore(results);
  const competency = competencyScore(ratings as number[]);
  return { kpis: results, kpi, competency, overall: overallScore({ kpi, competency }, rules.split) };
}

export type FinalScore = SheetScore & { quarterAverage: number | null; final: number };

/** The score of the whole appraisal. An annual one also counts the quarters, when there are any. */
export function finalScore(kpis: AppraisalKpi[], sheet: AppraisalSheet, rules: AppraisalRules, quarters: readonly number[]): FinalScore | null {
  const score = scoreSheet(kpis, sheet, rules);
  if (!score) return null;
  if (quarters.length === 0) return { ...score, quarterAverage: null, final: score.overall };
  const quarterAverage = roundScore(quarters.reduce((sum, value) => sum + value, 0) / quarters.length);
  const { annualSplit } = rules;
  return { ...score, quarterAverage, final: roundScore((quarterAverage * annualSplit.quarters + score.overall * annualSplit.review) / 100) };
}

export const totalOf = (items: readonly { weight: number }[]) => items.reduce((sum, item) => sum + item.weight, 0);

/** What to do about weights that do not total 100%. Null when they do. */
export function weightProblem(total: number): string | null {
  if (total === 100) return null;
  return total < 100 ? `The weights total ${total}%. Add ${100 - total}% to reach 100%.` : `The weights total ${total}%. Take away ${total - 100}% to reach 100%.`;
}

/** A typed target or result: up to two decimals, commas allowed. Null when it is not a number. */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "");
  return /^\d{1,12}(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : null;
}

/** "95%", "3 complaints". */
export const withMeasure = (value: string, measure: string) => (measure === "%" ? `${value}%` : `${value} ${measure}`);

/** The hint above a box for a result or target: "In %", "In naira", "Out of 10". */
export const measureHint = (measure: string) => (/^out of /i.test(measure) ? `O${measure.slice(1)}` : `In ${measure}`);
