import type {
  AppraisalActor, AppraisalCycle, AppraisalCycleType, AppraisalDetail, AppraisalKpi, AppraisalSheet, AppraisalStage, Competency, Recommendation, StaffCategory,
} from "@/lib/api/types";
import { type CalendarDate, addDays, todayInLagos } from "@/lib/dates";
import { grantsFor } from "@/lib/mock/http";
import { appealReviewerOf, lineManagerOf, secondReviewerOf } from "@/lib/mock/managers";
import type { MockPerson } from "@/lib/mock/seed/people";
import { type MockStore, findNode, nearest } from "@/lib/mock/store";
import { bandFor, finalScore, stagesFor } from "@/modules/appraisals/rules";

/** `isPrivate` keeps an event from the person until the outcome. */
export type MockAppraisalEvent = { id: string; title: string; person: string; at: string; isPrivate?: boolean };
export type MockAppraisal = {
  id: string;
  personId: string;
  cycleId: string;
  stage: AppraisalStage;
  /** Null once finished. */
  actor: AppraisalActor | null;
  dueDate: CalendarDate;
  kpis: AppraisalKpi[];
  competencies: Competency[];
  self: AppraisalSheet | null;
  manager: AppraisalSheet | null;
  agreed: AppraisalSheet | null;
  recommendations: Recommendation[];
  trainingNeed: string;
  history: MockAppraisalEvent[];
} & Pick<AppraisalDetail, "meeting" | "response" | "calibration" | "note" | "appeal">;

const HOUR = 3_600_000;

/** A sample rule: the job title decides the kind of work. */
export const categoryOf = ({ jobTitle }: MockPerson): StaffCategory =>
  /manager|director/i.test(jobTitle) ? "manager" : /supervisor/i.test(jobTitle) ? "supervisor" : "frontline";

/** Goals and competencies for one person, from the role template for their work. Null when there is none. */
export function startingPoint(store: MockStore, person: MockPerson): Pick<MockAppraisal, "kpis" | "competencies"> | null {
  const { kpis, templates, competencies } = store.appraisalLibrary;
  const category = categoryOf(person);
  const unit = nearest(store, person.org_node_id, ["unit", "office"]);
  const unitTemplate = (unit && findNode(store, unit.id)?.template) ?? "Office";
  const template = templates.find((item) => item.category === category && item.unitTemplate === unitTemplate);
  const chosen = competencies.filter((item) => item.categories.includes(category));
  if (!template || chosen.length === 0) return null;
  return {
    kpis: template.kpis.map(({ kpiId, target, weight }) => {
      const { id, name, measure, direction } = kpis.find((item) => item.id === kpiId)!;
      return { id, name, measure, direction, target, weight };
    }),
    competencies: structuredClone(chosen),
  };
}

/** Who is appraised: BIG staff with an account that allows it and somebody to review them. */
export const canBeAppraised = (store: MockStore, person: MockPerson) =>
  person.staffNo !== null && person.status === "active" && grantsFor(store, person).some((grant) => grant.permission === "appraisal.own");

export function newAppraisal(store: MockStore, person: MockPerson, cycle: AppraisalCycle, id: string, dueDate: CalendarDate): MockAppraisal | null {
  const start = startingPoint(store, person);
  if (!start || !lineManagerOf(store, person)) return null;
  return {
    id, personId: person.id, cycleId: cycle.id, stage: "goals", actor: "person", dueDate, ...start,
    self: null, manager: null, agreed: null, meeting: null, recommendations: [], trainingNeed: "", response: null, calibration: null, note: null, appeal: null, history: [],
  };
}

/** The history entry that marks the day the ratings were shared. */
export const SHARED_TITLE = "Manager review shared for the meeting";
export const sharedOn = (item: MockAppraisal): CalendarDate | null => {
  const event = item.history.findLast(({ title }) => title === SHARED_TITLE);
  return event ? todayInLagos(new Date(event.at)) : null;
};

export const quarterOf = (date: CalendarDate) => Math.ceil(Number(date.slice(5, 7)) / 3);
export function periodOf(type: AppraisalCycleType, year: number, quarter: number): { name: string; start: CalendarDate; end: CalendarDate } {
  if (type === "annual") return { name: `Annual review, ${year}`, start: `${year}-01-01`, end: `${year}-12-31` };
  const month = (value: number) => String(value).padStart(2, "0");
  const next = quarter === 4 ? `${year + 1}-01-01` : `${year}-${month(quarter * 3 + 1)}-01`;
  return { name: `Quarter ${quarter}, ${year}`, start: `${year}-${month(quarter * 3 - 2)}-01`, end: addDays(next, -1) };
}
export const currentRules = (store: MockStore): AppraisalCycle["rules"] => {
  const { split, kpiConversion, ratingBands, annualSplit } = store.settings.appraisal;
  return structuredClone({ split: split.value, kpiConversion: kpiConversion.value, ratingBands: ratingBands.value, annualSplit: annualSplit.value });
};

/** Invented results that differ from person to person, and between the two reviews. */
function sampleSheet({ kpis, competencies }: Pick<MockAppraisal, "kpis" | "competencies">, seed: number, by: "self" | "manager"): AppraisalSheet {
  const shift = by === "self" ? 6 : 0;
  return {
    kpis: kpis.map((kpi, index) => {
      const percent = 58 + ((seed * 17 + index * 29) % 66) + shift;
      const actual = kpi.direction === "higher" ? (kpi.target * percent) / 100 : (kpi.target * 100) / percent;
      const highest = kpi.measure === "%" && kpi.target < 100 ? 100 : kpi.measure === "out of 10" ? 10 : Infinity;
      const rounded = kpi.target >= 1000 ? Math.round(actual) : Math.round(actual * 10) / 10;
      return { id: kpi.id, actual: Math.min(highest, rounded), evidence: by === "self" ? "Sample evidence: monthly report." : "", comment: "", attachments: [] };
    }),
    competencies: competencies.map(({ id }, index) => {
      const rating = 2 + ((seed * 5 + index * 3) % 4);
      return { id, rating: by === "self" ? Math.min(5, rating + ((seed + index) % 4 === 0 ? 2 : 0)) : rating, comment: "" };
    }),
  };
}

type Place = { stage: AppraisalStage; actor: AppraisalActor | null };
const OWNERS: Record<AppraisalStage, AppraisalActor | null> = {
  goals: "person", self_review: "person", manager_review: "manager", meeting: "manager", second_level_review: "second", calibration: "hr", outcome: null,
};
/** Places that show each kind of turn to somebody on the demo sign-in page. */
const DEMO_PLACES: Record<string, Place> = {
  "demo-staff": { stage: "self_review", actor: "person" },
  "demo-supervisor": { stage: "outcome", actor: null },
  "demo-unit-manager": { stage: "meeting", actor: "person" },
  "demo-guest-house-manager": { stage: "goals", actor: "person" },
  "demo-hr": { stage: "self_review", actor: "person" },
  "staff-sm-sales-floor-2": { stage: "manager_review", actor: "manager" },
  "staff-sm-checkout-1": { stage: "second_level_review", actor: "second" },
  "staff-sm-checkout-2": { stage: "meeting", actor: "person" },
  "supervisor-sm-checkout": { stage: "goals", actor: "manager" },
  "supervisor-sm-stockroom": { stage: "meeting", actor: "manager" },
  "staff-rs-kitchen-1": { stage: "outcome", actor: "appeal" },
};
const QUARTER_STAGES = stagesFor("quarterly");

/** Fills in everything that must already have happened at a stage. */
function moveTo(store: MockStore, item: MockAppraisal, person: MockPerson, { stage, actor }: Place, seed: number, now: Date) {
  const order = stagesFor("annual");
  const reached = order.indexOf(stage);
  const has = (name: AppraisalStage) => reached > order.indexOf(name);
  const manager = lineManagerOf(store, person)!;
  const second = secondReviewerOf(store, person);
  const at = (step: number) => new Date(now.getTime() - (14 - step) * 24 * HOUR).toISOString();
  const add = (step: number, title: string, name: string) => item.history.push({ id: `${item.id}-${step}`, title, person: name, at: at(step) });
  Object.assign(item, { stage, actor });
  if (stage === "goals" && actor === "manager") add(1, "Goals sent to the manager", person.name);
  if (has("goals")) {
    add(1, "Goals sent to the manager", person.name);
    add(2, "Goals agreed", manager.name);
  }
  if (has("self_review")) {
    item.self = sampleSheet(item, seed, "self");
    add(3, "Self-review sent", person.name);
  }
  if (has("manager_review")) {
    item.manager = sampleSheet(item, seed, "manager");
    add(5, SHARED_TITLE, manager.name);
  }
  if (has("meeting") || (stage === "meeting" && actor === "person")) {
    item.agreed = structuredClone(item.manager);
    item.meeting = {
      heldOn: addDays(todayInLagos(now), -6),
      strengths: "Sample text: reliable, and good with customers.", gaps: "Sample text: records are sometimes late.", developmentPlan: "Sample text: a day with the records team next month.",
    };
    item.recommendations = seed % 3 === 0 ? ["training"] : seed % 3 === 1 ? ["increment"] : [];
    item.trainingNeed = seed % 3 === 0 ? ["Customer service", "Stock records", "Food safety"][seed % 9 === 0 ? 0 : seed % 2 === 0 ? 1 : 2] : "";
    add(7, "Agreed scores recorded", manager.name);
  }
  if (has("meeting")) {
    const disagrees = seed % 9 === 4;
    item.response = { choice: disagrees ? "disagreed" : "acknowledged", comment: disagrees ? "Sample comment: one month of results is missing." : "", at: at(8) };
    add(8, disagrees ? "Disagreed with a comment" : "Acknowledged", person.name);
  }
  if (has("second_level_review") && second) add(10, "Scores confirmed at second level", second.name);
  if (actor === "appeal") {
    item.appeal = { reason: "Sample reason: two of my results were left out of the review.", at: at(12), decision: null, comment: null, by: null };
    add(12, "Appeal sent", person.name);
  }
}

export function seedAppraisals(store: MockStore, now: Date): { cycles: AppraisalCycle[]; appraisals: MockAppraisal[] } {
  const today = todayInLagos(now);
  const rules = currentRules(store);
  const cycle = (type: AppraisalCycleType, year: number, quarter: number, status: AppraisalCycle["status"]): AppraisalCycle =>
    ({ id: type === "annual" ? `${year}-annual` : `${year}-q${quarter}`, ...periodOf(type, year, quarter), type, status, rules });
  let [year, quarter] = [Number(today.slice(0, 4)), quarterOf(today)];
  const cycles = [cycle("quarterly", year, quarter, "open")];
  for (let count = 0; count < 3; count += 1) {
    [year, quarter] = quarter === 1 ? [year - 1, 4] : [year, quarter - 1];
    cycles.push(cycle("quarterly", year, quarter, "closed"));
  }
  const [current, ...finished] = cycles;
  const annual = cycle("annual", Number(finished[0].start.slice(0, 4)), 0, "open");

  const appraisals: MockAppraisal[] = [];
  const people = store.people.filter((person) => canBeAppraised(store, person));
  for (const [cycleIndex, one] of [current, annual, ...finished].entries()) {
    for (const [index, person] of people.entries()) {
      const isLate = one === current && index % 4 === 0 && person.id !== "demo-staff";
      const dueDate = person.id === "demo-staff" ? addDays(today, 5) : isLate ? addDays(today, -3 - (index % 5)) : addDays(today, 4 + (index % 9));
      const item = newAppraisal(store, person, one, `AP-${String(appraisals.length + 1).padStart(4, "0")}`, dueDate);
      if (!item) continue;
      const usual: AppraisalStage =
        one === current ? QUARTER_STAGES[index % QUARTER_STAGES.length] : one === annual ? (person.demoRole ? "calibration" : index % 7 === 3 ? "second_level_review" : index % 7 === 5 ? "manager_review" : "calibration") : "outcome";
      const place = (one === current && DEMO_PLACES[person.id]) || { stage: usual, actor: OWNERS[usual] };
      // Nobody is left to check an appraisal where the only second reviewer is the person.
      const isSkipped = place.stage === "second_level_review" && !secondReviewerOf(store, person);
      const seed = index + cycleIndex * 11;
      moveTo(store, item, person, isSkipped ? { stage: "outcome", actor: null } : place, seed, one.status === "open" ? now : new Date(`${addDays(one.end, 20)}T10:00:00Z`));
      appraisals.push(item);
    }
  }
  return { cycles: [current, annual, ...finished], appraisals };
}

export const scoreOf = (store: MockStore, item: MockAppraisal): { score: number; band: string; quarters: { cycle: string; score: number }[] } | null => {
  if (!item.agreed) return null;
  const { rules } = store.appraisalCycles.find((one) => one.id === item.cycleId)!;
  const quarters = quartersOf(store, item);
  const made = finalScore(item.kpis, item.agreed, rules, quarters.map(({ score }) => score));
  if (!made) return null;
  const score = item.calibration?.score ?? made.final;
  return { score, band: bandFor(score, rules.ratingBands), quarters };
};

/** The finished quarters in the year of an annual appraisal. */
export function quartersOf(store: MockStore, item: MockAppraisal): { cycle: string; score: number }[] {
  const cycle = store.appraisalCycles.find((one) => one.id === item.cycleId)!;
  if (cycle.type !== "annual") return [];
  return store.appraisalCycles
    .filter((one) => one.type === "quarterly" && one.start >= cycle.start && one.end <= cycle.end)
    .sort((a, b) => a.start.localeCompare(b.start))
    .flatMap((one) => {
      const quarter = store.appraisals.find((other) => other.cycleId === one.id && other.personId === item.personId && other.stage === "outcome" && !other.actor);
      const made = quarter && scoreOf(store, quarter);
      return made ? [{ cycle: one.name, score: made.score }] : [];
    });
}

export const holderOfActor = (store: MockStore, item: Pick<MockAppraisal, "actor">, person: MockPerson) => {
  switch (item.actor) {
    case "person": return { id: person.id, name: person.name, role: "Staff member" };
    case "manager": return withRole(lineManagerOf(store, person), "Manager");
    case "second": return withRole(secondReviewerOf(store, person), "Second-level reviewer");
    case "appeal": return withRole(appealReviewerOf(store, person), "Appeal reviewer");
    case "hr": return { id: null, name: null, role: "Group HR" };
    case null: return null;
  }
};
const withRole = (ref: { id: string; name: string } | null, role: string) => ({ id: ref?.id ?? null, name: ref?.name ?? null, role });
