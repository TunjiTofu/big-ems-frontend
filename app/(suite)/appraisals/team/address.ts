import type { AppraisalStage } from "@/lib/api/types";
import { STAGE_LABELS } from "@/modules/appraisals/rules";

export const REPORTS = { completion: "Completion by unit", spread: "Ratings by unit", kpis: "KPI achievement by unit", training: "Training needs" } as const;
export type Report = keyof typeof REPORTS;
export const STAGES = Object.keys(STAGE_LABELS) as AppraisalStage[];

/** `?stage=meeting&turn=1`, `?tab=reports&report=kpis&cycle=2026-q3`. */
export function readTeamAddress(params: URLSearchParams) {
  return {
    tab: params.get("tab") === "reports" ? ("reports" as const) : ("appraisals" as const),
    stage: STAGES.find((stage) => stage === params.get("stage")),
    turn: params.get("turn") === "1" ? (1 as const) : undefined,
    cycleId: params.get("cycle") ?? undefined,
    report: (Object.keys(REPORTS) as Report[]).find((report) => report === params.get("report")) ?? "completion",
  };
}
