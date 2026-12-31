export type WeightedScore = { weight: number; score: number };

/** Scores keep two decimals. */
export const roundScore = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function totalWeight(items: readonly { weight: number }[]): number {
  return items.reduce((sum, item) => sum + item.weight, 0);
}

export function weightsAreComplete(items: readonly { weight: number }[]): boolean {
  return totalWeight(items) === 100;
}

/** Weighted average on the 1–5 scale. Weights are whole percentages that total 100. */
export function kpiScore(kpis: readonly WeightedScore[]): number {
  if (!weightsAreComplete(kpis)) throw new RangeError("KPI weights must total 100%.");
  return roundScore(kpis.reduce((sum, kpi) => sum + kpi.weight * kpi.score, 0) / 100);
}

export function competencyScore(ratings: readonly number[]): number {
  if (ratings.length === 0) throw new RangeError("At least one competency rating is needed.");
  return roundScore(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length);
}

/** `split` comes from HR settings, for example 60 and 40. */
export function overallScore(
  scores: { kpi: number; competency: number },
  split: { kpi: number; competency: number },
): number {
  if (split.kpi + split.competency !== 100) throw new RangeError("The split must total 100%.");
  return roundScore((scores.kpi * split.kpi + scores.competency * split.competency) / 100);
}
