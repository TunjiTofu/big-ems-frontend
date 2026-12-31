import { type ApiOptions, request } from "@/lib/api/client";
import type {
  AppraisalCompletion, AppraisalCycleSummary, AppraisalCycleType, AppraisalDetail, AppraisalLibrary, AppraisalMeeting, AppraisalSheet, AppraisalStage, AppraisalTask,
  CalibrationRow, Competency, ItemResponse, Kpi, KpiAchievement, ListMeta, ListResponse, PersonAppraisals, RatingSpread, Recommendation, RoleTemplate, Settings, TeamAppraisal, TrainingNeed,
} from "@/lib/api/types";

type Paged = { orgNodeId?: string; page?: number; perPage?: number };
export type TeamAppraisalQuery = Paged & { cycleId?: string; stage?: AppraisalStage; turn?: 1 };
export type AppraisalReportQuery = Paged & { cycleId?: string };

const one = (id: string) => `/appraisals/${encodeURIComponent(id)}`;
const send = (id: string, step: string, body: unknown, options?: ApiOptions) => request<ItemResponse<AppraisalDetail>>(`${one(id)}/${step}`, { method: "POST", body }, options);

export const listMyAppraisals = (options?: ApiOptions) => request<ItemResponse<PersonAppraisals>>("/appraisals/mine", {}, options);
export const listStaffAppraisals = (personId: string, options?: ApiOptions) => request<ItemResponse<PersonAppraisals>>(`/staff/${encodeURIComponent(personId)}/appraisals`, {}, options);
export const listTeamAppraisals = (query: TeamAppraisalQuery, options?: ApiOptions) => request<ListResponse<TeamAppraisal>>("/appraisals/team", { query }, options);
export const listOverdueAppraisals = (query: Paged = {}, options?: ApiOptions) => request<ListResponse<AppraisalTask>>("/appraisals/overdue", { query }, options);
export const getAppraisal = (id: string, options?: ApiOptions) => request<ItemResponse<AppraisalDetail>>(one(id), {}, options);

export const sendGoals = (id: string, kpis: { id: string; target: number; weight: number }[]) => send(id, "goals", { kpis });
export const decideGoals = (id: string, input: { action: "agree" | "return"; comment: string }) => send(id, "goals-decision", input);
export const sendSelfReview = (id: string, sheet: AppraisalSheet) => send(id, "self-review", sheet);
/** Shares the manager's ratings with the person, for the meeting. */
export const shareManagerReview = (id: string, sheet: AppraisalSheet) => send(id, "manager-review", sheet);
export const recordMeeting = (id: string, input: AppraisalSheet & AppraisalMeeting & { recommendations: Recommendation[]; trainingNeed: string }) => send(id, "meeting", input);
export const respondToAppraisal = (id: string, input: { action: "acknowledged" | "disagreed"; comment: string }) => send(id, "response", input);
export const sendSecondReview = (id: string, input: { action: "confirm" | "return"; comment: string }) => send(id, "second-review", input);
export const sendAppeal = (id: string, reason: string) => send(id, "appeal", { reason });
export const decideAppeal = (id: string, input: { action: "review_again" | "keep"; comment: string }) => send(id, "appeal-decision", input);

const cycle = (id: string) => `/appraisal-cycles/${encodeURIComponent(id)}`;
export type OpenedCycle = { cycle: AppraisalCycleSummary; included: number; leftOut: { name: string; reason: string }[] };
export const listAppraisalCycles = (options?: ApiOptions) => request<ListResponse<AppraisalCycleSummary>>("/appraisal-cycles", { query: { perPage: 100 } }, options);
/** Today's year and quarter, and how many people a new cycle would cover. */
export const getOpeningInfo = (options?: ApiOptions) => request<ItemResponse<{ year: number; quarter: number; people: number }>>("/appraisal-cycles/opening", {}, options);
export const openAppraisalCycle = (input: { type: AppraisalCycleType; year: number; quarter: number | null }) => request<ItemResponse<OpenedCycle>>("/appraisal-cycles", { method: "POST", body: input });
export const closeAppraisalCycle = (id: string) => request<ItemResponse<AppraisalCycleSummary>>(`${cycle(id)}/close`, { method: "POST" });
/** `waiting` counts everyone in calibration; `notReady` those who have not reached it. */
export type Calibration = { data: { spread: RatingSpread[]; rows: CalibrationRow[]; waiting: number; notReady: number }; meta: ListMeta };
export const getCalibration = (id: string, query: Paged, options?: ApiOptions) => request<Calibration>(`${cycle(id)}/calibration`, { query }, options);
export const calibrateScore = (id: string, input: { score: number; reason: string }) => request<void>(`${one(id)}/calibration`, { method: "PUT", body: input });
export const releaseCalibration = (id: string) => request<ItemResponse<{ released: number }>>(`${cycle(id)}/release`, { method: "POST" });

export const reportCompletion = (query: AppraisalReportQuery, options?: ApiOptions) => request<ListResponse<AppraisalCompletion>>("/appraisals/reports/completion", { query }, options);
export const reportSpread = (query: AppraisalReportQuery, options?: ApiOptions) => request<ListResponse<RatingSpread>>("/appraisals/reports/spread", { query }, options);
export const reportKpis = (query: AppraisalReportQuery, options?: ApiOptions) => request<ListResponse<KpiAchievement>>("/appraisals/reports/kpis", { query }, options);
export const reportTraining = (query: AppraisalReportQuery, options?: ApiOptions) => request<ListResponse<TrainingNeed>>("/appraisals/reports/training", { query }, options);

export const getAppraisalLibrary = (options?: ApiOptions) => request<ItemResponse<AppraisalLibrary>>("/appraisal-library", {}, options);
const save = (list: string, id: string | null, body: unknown) =>
  request<ItemResponse<AppraisalLibrary>>(`/appraisal-library/${list}${id ? `/${encodeURIComponent(id)}` : ""}`, { method: id ? "PUT" : "POST", body });
export const saveKpi = (id: string | null, input: Omit<Kpi, "id" | "sample">) => save("kpis", id, input);
export const saveRoleTemplate = (id: string, kpis: RoleTemplate["kpis"]) => save("templates", id, { kpis });
export const saveCompetency = (id: string | null, input: Omit<Competency, "id" | "sample">) => save("competencies", id, input);
export const getAppraisalSettings = (options?: ApiOptions) => request<ItemResponse<Settings["appraisal"]>>("/settings/appraisal", {}, options);
type Values<T extends Record<string, { value: unknown }>> = { [Key in keyof T]?: T[Key]["value"] };
/** Only the figures given change. */
export const saveAppraisalSettings = (changes: Values<Settings["appraisal"]>) => request<ItemResponse<Settings["appraisal"]>>("/settings/appraisal", { method: "PATCH", body: changes });
