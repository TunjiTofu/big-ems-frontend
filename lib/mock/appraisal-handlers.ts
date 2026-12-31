import { z } from "zod";
import type {
  AppraisalAction, AppraisalCompletion, AppraisalCycle, AppraisalCycleSummary, AppraisalDetail, AppraisalSheet, AppraisalStage, AppraisalTask,
  CalibrationRow, KpiAchievement, PastAppraisal, PersonAppraisals, RatingSpread, Settings, TeamAppraisal, TrainingNeed,
} from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import { addDays, isCalendarDate, todayInLagos } from "@/lib/dates";
import { type Context, type MockRoute, type Result, type Session, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { appealReviewerOf, lineManagerOf, secondReviewerOf } from "@/lib/mock/managers";
import { notify } from "@/lib/mock/notify";
import {
  type MockAppraisal, canBeAppraised, currentRules, holderOfActor, newAppraisal, periodOf, quarterOf, quartersOf, scoreOf,
  SHARED_TITLE, sharedOn,
} from "@/lib/mock/seed/appraisals";
import { type MockStore, findNode, findPerson, nearest, orgPath } from "@/lib/mock/store";
import { isWithin } from "@/lib/permissions";
import { RECOMMENDATIONS, bandFor, percentOfTarget, stagesFor, totalOf, weightProblem } from "@/modules/appraisals/rules";

const personOf = (store: MockStore, item: MockAppraisal) => findPerson(store, item.personId)!;
const cycleOf = (store: MockStore, item: MockAppraisal) => store.appraisalCycles.find((cycle) => cycle.id === item.cycleId)!;
const unitOf = (store: MockStore, item: MockAppraisal) => nearest(store, personOf(store, item).org_node_id, ["unit", "office"])!;
const isFinished = (item: MockAppraisal) => item.stage === "outcome" && item.actor === null;
/** People who left are no longer waited for. */
const isLive = (store: MockStore, item: MockAppraisal) => personOf(store, item).status === "active" && cycleOf(store, item).status === "open";

/** Never true for the person themselves: they get the person's view, whatever else they may do. */
function oversees(store: MockStore, { person, can }: Session, item: MockAppraisal): boolean {
  if (item.personId === person.id) return false;
  const subject = personOf(store, item);
  const scope = { orgPath: orgPath(store, subject.org_node_id) };
  return (
    can("appraisal.view", scope) || can("appraisal.review", scope) ||
    [lineManagerOf(store, subject), secondReviewerOf(store, subject)].some((other) => other?.id === person.id) ||
    (item.appeal !== null && appealReviewerOf(store, subject)?.id === person.id)
  );
}

function toTask(store: MockStore, item: MockAppraisal, viewerId: string): AppraisalTask {
  const person = personOf(store, item);
  const holder = isLive(store, item) ? holderOfActor(store, item, person) : null;
  return {
    id: item.id, cycle: cycleOf(store, item).name, person: { id: person.id, name: person.name }, stage: item.stage, dueDate: item.dueDate,
    waitsOn: holder && { actor: item.actor!, role: holder.role, name: holder.name },
    // Group HR calibrates a whole cycle at once, on the Cycles page.
    isYourTurn: holder?.id === viewerId,
  };
}
const toTeamItem = (store: MockStore, item: MockAppraisal, viewerId: string): TeamAppraisal => {
  const { org_node_id } = personOf(store, item);
  return { ...toTask(store, item, viewerId), unit: unitOf(store, item), department: findNode(store, org_node_id)!.name };
};
function toPast(store: MockStore, item: MockAppraisal): PastAppraisal {
  const score = isFinished(item) ? scoreOf(store, item) : null;
  return { id: item.id, cycle: cycleOf(store, item).name, score: score?.score ?? null, band: score?.band ?? null };
}

function actionsFor(store: MockStore, item: MockAppraisal, viewerId: string): AppraisalAction[] {
  if (!isLive(store, item)) return [];
  if (isFinished(item)) return item.personId === viewerId && !item.appeal && appealReviewerOf(store, personOf(store, item)) ? ["appeal"] : [];
  if (holderOfActor(store, item, personOf(store, item))?.id !== viewerId) return [];
  switch (item.stage) {
    case "goals": return [item.actor === "person" ? "set_goals" : "decide_goals"];
    case "self_review": return ["self_review"];
    case "manager_review": return ["manager_review"];
    case "meeting": return [item.actor === "person" ? "respond" : "record_meeting"];
    case "second_level_review": return ["second_review"];
    case "calibration": return [];
    case "outcome": return ["decide_appeal"];
  }
}

function toDetail(store: MockStore, item: MockAppraisal, viewerId: string): AppraisalDetail {
  const person = personOf(store, item);
  const cycle = cycleOf(store, item);
  const isOwn = item.personId === viewerId;
  const order = stagesFor("annual");
  const isPast = (stage: AppraisalStage) => order.indexOf(item.stage) > order.indexOf(stage);
  const isOutcome = item.stage === "outcome";
  // The person sees the manager's ratings once shared, the agreed scores once sent, and the rest at the outcome.
  const seesManager = !isOwn || isPast("manager_review");
  const seesAgreed = !isOwn || isPast("meeting") || (item.stage === "meeting" && item.actor === "person");
  const seesAll = !isOwn || isOutcome;
  const score = scoreOf(store, item);
  return {
    ...toTask(store, item, viewerId),
    type: cycle.type, period: { start: cycle.start, end: cycle.end }, isOpen: cycle.status === "open",
    jobTitle: person.jobTitle, department: findNode(store, person.org_node_id)!.name,
    manager: lineManagerOf(store, person), secondReviewer: secondReviewerOf(store, person),
    rules: cycle.rules, kpis: item.kpis, competencies: item.competencies,
    self: item.self, managerSheet: seesManager ? item.manager : null, agreed: seesAgreed ? item.agreed : null,
    quarters: quartersOf(store, item),
    meeting: seesAgreed ? item.meeting : null, sharedOn: seesManager ? sharedOn(item) : null, response: item.response,
    recommendations: seesAll ? item.recommendations : null, trainingNeed: seesAll ? item.trainingNeed || null : null,
    calibration: seesAll ? item.calibration : null,
    outcome: isOutcome && score ? { score: score.score, band: score.band } : null,
    note: !isOwn || item.actor === "person" ? item.note : null,
    appeal: item.appeal,
    history: item.history.filter((event) => seesAll || !event.isPrivate).map(({ id, title, person: name, at }) => ({ id, title, person: name, at })).reverse(),
    actions: actionsFor(store, item, viewerId),
  };
}

// ---- Reading

const byDate = (a: MockAppraisal, b: MockAppraisal) => a.dueDate.localeCompare(b.dueDate);
function appraisalsOf(store: MockStore, personId: string, viewerId: string): PersonAppraisals {
  const items = store.appraisals.filter((item) => item.personId === personId);
  const start = (item: MockAppraisal) => cycleOf(store, item).start;
  return {
    current: items.filter((item) => isLive(store, item) && !isFinished(item)).map((item) => ({ item, task: toTask(store, item, viewerId) }))
      .sort((a, b) => Number(b.task.isYourTurn) - Number(a.task.isYourTurn) || byDate(a.item, b.item)).map(({ task }) => task),
    past: items.filter((item) => !isLive(store, item) || isFinished(item)).sort((a, b) => start(b).localeCompare(start(a))).map((item) => toPast(store, item)),
  };
}
const listMine = ({ store, session }: Context): Result => {
  if (!session.can("appraisal.own")) throw forbidden();
  return { body: { data: appraisalsOf(store, session.person.id, session.person.id) } };
};
const listForPerson = ({ store, session, params }: Context): Result => {
  const person = findPerson(store, params.id);
  if (params.id !== session.person.id) {
    const scope = person && { orgPath: orgPath(store, person.org_node_id) };
    if (!scope || !(session.can("appraisal.view", scope) || session.can("appraisal.review", scope))) throw forbidden();
  }
  return { body: { data: appraisalsOf(store, params.id, session.person.id) } };
};

function placeFilter(store: MockStore, query: URLSearchParams) {
  const nodeId = query.get("orgNodeId");
  const within = nodeId ? findNode(store, nodeId)?.path : undefined;
  if (nodeId && !within) throw invalid({ orgNodeId: ["Choose a unit."] });
  return (item: MockAppraisal) => !within || isWithin(orgPath(store, personOf(store, item).org_node_id), within);
}
const mayLookAround = ({ can }: Session) => can("appraisal.review") || can("appraisal.view");

const listTeam = ({ store, session, query }: Context): Result => {
  if (!mayLookAround(session)) throw forbidden();
  const inPlace = placeFilter(store, query);
  const cycleId = query.get("cycleId");
  const stage = query.get("stage");
  const items = store.appraisals
    .filter((item) => (cycleId ? item.cycleId === cycleId : isLive(store, item)) && (!stage || item.stage === stage) && inPlace(item) && oversees(store, session, item))
    .map((item) => toTeamItem(store, item, session.person.id))
    .filter((item) => query.get("turn") !== "1" || item.isYourTurn)
    .sort((a, b) => Number(b.isYourTurn) - Number(a.isYourTurn) || Number(!a.waitsOn) - Number(!b.waitsOn) || a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  return { body: paginate(items, query) };
};
const listOverdue = ({ store, session, query }: Context): Result => {
  if (!mayLookAround(session)) throw forbidden();
  const inPlace = placeFilter(store, query);
  const items = store.appraisals
    .filter((item) => isLive(store, item) && !isFinished(item) && item.dueDate < todayInLagos() && inPlace(item) && oversees(store, session, item))
    .sort(byDate).map((item) => toTask(store, item, session.person.id));
  return { body: paginate(items, query) };
};

/** The same answer for "missing" and "not allowed", so that ids cannot be probed. */
function read({ store, session, params }: Context): MockAppraisal {
  const item = store.appraisals.find((candidate) => candidate.id === params.id);
  if (!item || !(item.personId === session.person.id || oversees(store, session, item))) throw forbidden();
  return item;
}
const getOne = (context: Context): Result => ({ body: { data: toDetail(context.store, read(context), context.session.person.id) } });

// ---- Moving through the stages

function readFor(context: Context, action: AppraisalAction): MockAppraisal {
  const item = read(context);
  if (!actionsFor(context.store, item, context.session.person.id).includes(action)) {
    throw invalid({ form: ["This step has already been done, or it is not yours to do. Reload the page to see where the appraisal is now."] });
  }
  return item;
}
function record({ session }: Context, item: MockAppraisal, title: string, isPrivate = false) {
  item.history.push({ id: `${item.id}-${item.history.length + 1}-${Date.now()}`, title, person: session.person.name, at: new Date().toISOString(), isPrivate });
}
const TURN_TEXT: Record<string, string> = {
  "goals/person": "Check your goals again", "goals/manager": "Agree the goals of {name}", "self_review/person": "Your self-review is open",
  "manager_review/manager": "Review the work of {name}", "meeting/manager": "Hold the appraisal meeting with {name}", "meeting/person": "Read your agreed scores and answer",
  "second_level_review/second": "Check the appraisal of {name}", "outcome/appeal": "Decide the appeal of {name}",
};
/** Hands the appraisal on, sets the new due date and tells whoever is next. */
function moveOn({ store, session }: Context, item: MockAppraisal, stage: AppraisalStage, actor: MockAppraisal["actor"]) {
  const today = todayInLagos();
  const person = personOf(store, item);
  const cycle = cycleOf(store, item);
  Object.assign(item, { stage, actor });
  // A self-review covers the whole period, so its days start when the period ends.
  const from = stage === "self_review" && cycle.end > today ? cycle.end : today;
  item.dueDate = addDays(from, store.settings.appraisal.stageDays.value);
  const holder = holderOfActor(store, item, person);
  const message = TURN_TEXT[`${stage}/${actor}`];
  if (message && holder?.id && holder.id !== session.person.id) notify(store, holder.id, "appraisal_due", message.replace("{name}", person.name), `/appraisals/${item.id}`);
  if (isFinished(item)) notify(store, person.id, "appraisal_due", `The outcome of ${cycle.name} is ready`, `/appraisals/${item.id}`);
}
const done = ({ store, session }: Context, item: MockAppraisal): Result => ({ body: { data: toDetail(store, item, session.person.id) } });

const comment = z.string().trim().max(1000, "Shorten the comment to 1,000 characters or fewer.").default("");
const amount = (message: string) => z.number({ error: message }).min(0, "Enter zero or more.").max(999_999_999_999, "Enter a smaller number.");
const weight = z.int({ error: "Enter a whole number from 1 to 100." }).min(1, "Enter a whole number from 1 to 100.").max(100, "Enter a whole number from 1 to 100.");
const target = amount("Enter a target.").refine((value) => value > 0, "Enter a target above zero.");

const setGoals = (context: Context): Result => {
  const item = readFor(context, "set_goals");
  const { kpis } = parse(z.object({ kpis: z.array(z.object({ id: z.string(), target, weight })) }), context.body);
  if (kpis.length !== item.kpis.length || item.kpis.some((kpi) => !kpis.some((other) => other.id === kpi.id))) throw invalid({ form: ["The goals have changed. Reload the page."] });
  const problem = weightProblem(totalOf(kpis));
  if (problem) throw invalid({ weights: [problem] });
  item.kpis = item.kpis.map((kpi) => ({ ...kpi, ...kpis.find((other) => other.id === kpi.id) }));
  item.note = null;
  record(context, item, "Goals sent to the manager");
  moveOn(context, item, "goals", "manager");
  return done(context, item);
};

/** A comment is needed for every answer but the first one. */
const decision = <const T extends readonly [string, string]>(actions: T, message: string) =>
  z.object({ action: z.enum(actions), comment }).refine((value) => value.action === actions[0] || value.comment.length > 0, { path: ["comment"], message });
const noteFrom = ({ session }: Context, value: string) => ({ by: session.person.name, text: value, at: new Date().toISOString() });

const decideGoals = (context: Context): Result => {
  const item = readFor(context, "decide_goals");
  const input = parse(decision(["agree", "return"], "Write what has to change."), context.body);
  if (input.action === "agree") {
    item.note = null;
    record(context, item, "Goals agreed");
    moveOn(context, item, "self_review", "person");
  } else {
    item.note = noteFrom(context, input.comment);
    record(context, item, "Goals returned for changes");
    moveOn(context, item, "goals", "person");
  }
  return done(context, item);
};

const sheetSchema = z.object({
  kpis: z.array(z.object({ id: z.string(), actual: amount("Enter the result."), evidence: comment, comment, attachments: z.array(z.object({ id: z.string(), name: z.string() })).default([]) })),
  competencies: z.array(z.object({ id: z.string(), rating: z.int({ error: "Choose a rating." }).min(1, "Choose a rating.").max(5, "Choose a rating."), comment })),
});
function readSheet(item: MockAppraisal, input: AppraisalSheet): AppraisalSheet {
  const matches = (rows: { id: string }[], given: { id: string }[]) => rows.length === given.length && rows.every((row, index) => row.id === given[index].id);
  if (!matches(item.kpis, input.kpis) || !matches(item.competencies, input.competencies)) throw invalid({ form: ["This appraisal has changed. Reload the page."] });
  return { kpis: input.kpis, competencies: input.competencies };
}
const sendSelfReview = (context: Context): Result => {
  const item = readFor(context, "self_review");
  item.self = readSheet(item, parse(sheetSchema, context.body));
  record(context, item, "Self-review sent");
  moveOn(context, item, "manager_review", "manager");
  return done(context, item);
};
const shareManagerReview = (context: Context): Result => {
  const item = readFor(context, "manager_review");
  item.manager = readSheet(item, parse(sheetSchema, context.body));
  record(context, item, SHARED_TITLE);
  moveOn(context, item, "meeting", "manager");
  notify(context.store, item.personId, "appraisal_due", "Your manager shared their review for your meeting", `/appraisals/${item.id}`);
  return done(context, item);
};

const longText = (message: string) => text(message).max(2000, "Shorten this to 2,000 characters or fewer.");
const meetingSchema = sheetSchema.extend({
  heldOn: text("Enter the date of the meeting.").refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027."),
  strengths: longText("Write at least one strength."), gaps: longText("Write what could be better."), developmentPlan: longText("Write the development plan."),
  recommendations: z.array(z.enum(RECOMMENDATIONS as [string, ...string[]])), trainingNeed: z.string().trim().max(200, "Shorten this to 200 characters or fewer.").default(""),
}).refine((value) => !value.recommendations.includes("training") || value.trainingNeed.length > 0, { path: ["trainingNeed"], message: "Write which training is needed." });
const recordMeeting = (context: Context): Result => {
  const item = readFor(context, "record_meeting");
  const input = parse(meetingSchema, context.body);
  const problem = dateProblem(input.heldOn, { min: sharedOn(item), max: todayInLagos() });
  if (problem) throw invalid({ heldOn: [problem] });
  item.agreed = readSheet(item, input);
  item.meeting = { heldOn: input.heldOn, strengths: input.strengths, gaps: input.gaps, developmentPlan: input.developmentPlan };
  item.recommendations = input.recommendations as MockAppraisal["recommendations"];
  item.trainingNeed = input.recommendations.includes("training") ? input.trainingNeed : "";
  item.response = null;
  item.calibration = null;
  item.note = null;
  record(context, item, "Agreed scores recorded");
  moveOn(context, item, "meeting", "person");
  return done(context, item);
};

const afterSecond = (store: MockStore, item: MockAppraisal): [AppraisalStage, MockAppraisal["actor"]] => (cycleOf(store, item).type === "annual" ? ["calibration", "hr"] : ["outcome", null]);
const respond = (context: Context): Result => {
  const item = readFor(context, "respond");
  const input = parse(decision(["acknowledged", "disagreed"], "Write what you disagree with."), context.body);
  item.response = { choice: input.action, comment: input.comment, at: new Date().toISOString() };
  record(context, item, input.action === "acknowledged" ? "Acknowledged" : "Disagreed with a comment");
  if (secondReviewerOf(context.store, personOf(context.store, item))) moveOn(context, item, "second_level_review", "second");
  else {
    record(context, item, "Second-level review skipped: nobody else is left to check it");
    moveOn(context, item, ...afterSecond(context.store, item));
  }
  return done(context, item);
};
const secondReview = (context: Context): Result => {
  const item = readFor(context, "second_review");
  const input = parse(decision(["confirm", "return"], "Write what the manager has to look at again."), context.body);
  if (input.action === "confirm") {
    record(context, item, "Scores confirmed at second level");
    moveOn(context, item, ...afterSecond(context.store, item));
  } else {
    item.note = noteFrom(context, input.comment);
    item.response = null;
    record(context, item, "Returned to the manager to look at the scores again");
    moveOn(context, item, "meeting", "manager");
  }
  return done(context, item);
};

const sendAppeal = (context: Context): Result => {
  const item = readFor(context, "appeal");
  const { reason } = parse(z.object({ reason: longText("Write why you appeal.") }), context.body);
  item.appeal = { reason, at: new Date().toISOString(), decision: null, comment: null, by: null };
  record(context, item, "Appeal sent");
  moveOn(context, item, "outcome", "appeal");
  return done(context, item);
};
const decideAppeal = (context: Context): Result => {
  const { store, session } = context;
  const item = readFor(context, "decide_appeal");
  const input = parse(z.object({ action: z.enum(["review_again", "keep"]), comment: longText("Write the reason for your decision.") }), context.body);
  item.appeal = { ...item.appeal!, decision: input.action, comment: input.comment, by: session.person.name };
  const again = input.action === "review_again";
  record(context, item, again ? "Appeal accepted: the scores are reviewed again" : "Appeal closed: the outcome stays");
  if (again) {
    item.note = noteFrom(context, input.comment);
    item.response = null;
    moveOn(context, item, "meeting", "manager");
  } else item.actor = null;
  notify(store, item.personId, "appraisal_due", "Your appeal has been decided", `/appraisals/${item.id}`);
  return done(context, item);
};

// ---- Cycles and calibration

const visibleIn = ({ store, session }: Context, cycleId: string) => store.appraisals.filter((item) => item.cycleId === cycleId && oversees(store, session, item) && (cycleOf(store, item).status === "closed" || personOf(store, item).status === "active"));
function toSummary(context: Context, cycle: AppraisalCycle): AppraisalCycleSummary {
  const items = visibleIn(context, cycle.id);
  const today = todayInLagos();
  return {
    ...cycle, people: items.length, finished: items.filter(isFinished).length,
    overdue: items.filter((item) => isLive(context.store, item) && !isFinished(item) && item.dueDate < today).length,
    openAppeals: items.filter((item) => item.actor === "appeal").length,
  };
}
const listCycles = (context: Context): Result => {
  if (!mayLookAround(context.session)) throw forbidden();
  const cycles = [...context.store.appraisalCycles].sort((a, b) => a.status.localeCompare(b.status) * -1 || b.end.localeCompare(a.end) || a.type.localeCompare(b.type) * -1);
  return { body: paginate(cycles.map((cycle) => toSummary(context, cycle)), context.query) };
};
const requireManage = ({ can }: Session) => {
  if (!can("appraisal.settings.edit")) throw forbidden();
};
const openCycle = (context: Context): Result => {
  const { store, session, body } = context;
  requireManage(session);
  const input = parse(z.object({ type: z.enum(["quarterly", "annual"], { error: "Choose the type of cycle." }), year: z.int({ error: "Choose a year." }).min(2020).max(2100), quarter: z.int().min(1).max(4).nullable() }), body);
  if (input.type === "quarterly" && !input.quarter) throw invalid({ quarter: ["Choose a quarter."] });
  const id = input.type === "annual" ? `${input.year}-annual` : `${input.year}-q${input.quarter}`;
  const period = periodOf(input.type, input.year, input.quarter ?? 1);
  if (store.appraisalCycles.some((cycle) => cycle.id === id)) throw invalid({ [input.type === "annual" ? "year" : "quarter"]: [`${period.name} already exists. Choose another period.`] });
  const cycle: AppraisalCycle = { id, ...period, type: input.type, status: "open", rules: currentRules(store) };
  store.appraisalCycles.push(cycle);
  const leftOut: { name: string; reason: string }[] = [];
  const dueDate = addDays(todayInLagos(), store.settings.appraisal.stageDays.value);
  let included = 0;
  for (const person of store.people.filter((candidate) => canBeAppraised(store, candidate))) {
    const item = newAppraisal(store, person, cycle, `AP-${String(store.appraisals.length + 1).padStart(4, "0")}`, dueDate);
    if (!item) {
      leftOut.push({ name: person.name, reason: lineManagerOf(store, person) ? "No role template fits their work" : "Nobody is set as their manager" });
      continue;
    }
    store.appraisals.push(item);
    included += 1;
    if (person.id !== session.person.id) notify(store, person.id, "appraisal_due", `${cycle.name} is open. Set your goals`, `/appraisals/${item.id}`);
  }
  return { status: 201, body: { data: { cycle: toSummary(context, cycle), included, leftOut } } };
};
function readCycle({ store, params }: Context) {
  const cycle = store.appraisalCycles.find((candidate) => candidate.id === params.id);
  if (!cycle) throw notFound();
  return cycle;
}
const closeCycle = (context: Context): Result => {
  requireManage(context.session);
  const cycle = readCycle(context);
  const appeals = context.store.appraisals.filter((item) => item.cycleId === cycle.id && item.actor === "appeal").length;
  if (appeals > 0) throw invalid({ form: [`${appeals} ${appeals === 1 ? "appeal is" : "appeals are"} still open. Decide ${appeals === 1 ? "it" : "them"} first.`] });
  cycle.status = "closed";
  return { body: { data: toSummary(context, cycle) } };
};

const requireSettings = ({ can }: Session) => {
  if (!can("appraisal.settings.view")) throw forbidden();
};
const CALIBRATED: AppraisalStage[] = ["calibration", "outcome"];
const inCalibration = (context: Context, cycleId: string) => visibleIn(context, cycleId).filter((item) => CALIBRATED.includes(item.stage) && item.agreed);
const byUnit = (a: { unit: { name: string } }, b: { unit: { name: string } }) => a.unit.name.localeCompare(b.unit.name);

function spreadOf({ store }: Context, items: MockAppraisal[], rules: AppraisalCycle["rules"]): RatingSpread[] {
  const bands = [...rules.ratingBands].sort((a, b) => a.from - b.from);
  const units = new Map<string, { unit: RatingSpread["unit"]; scores: number[] }>();
  for (const item of items) {
    const score = scoreOf(store, item);
    if (!score) continue;
    const unit = unitOf(store, item);
    const row = units.get(unit.id) ?? { unit, scores: [] };
    row.scores.push(score.score);
    units.set(unit.id, row);
  }
  return [...units.values()].map(({ unit, scores }) => ({
    unit, people: scores.length, average: Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 100) / 100,
    bands: bands.map(({ label }) => ({ label, count: scores.filter((value) => bandFor(value, bands) === label).length })),
  })).sort(byUnit);
}
const getCalibration = (context: Context): Result => {
  requireSettings(context.session);
  const cycle = readCycle(context);
  if (cycle.type !== "annual") throw notFound();
  const inPlace = placeFilter(context.store, context.query);
  const all = inCalibration(context, cycle.id);
  const rows = all.filter((item) => item.stage === "calibration" && inPlace(item)).map((item): CalibrationRow => {
    const score = scoreOf(context.store, item)!;
    return {
      id: item.id, person: personOf(context.store, item).name, unit: unitOf(context.store, item), manager: lineManagerOf(context.store, personOf(context.store, item))?.name ?? null,
      agreedScore: scoreOf(context.store, { ...item, calibration: null })!.score, change: item.calibration, score: score.score, band: score.band,
    };
  }).sort((a, b) => byUnit(a, b) || a.person.localeCompare(b.person));
  const page = paginate(rows, context.query);
  const early = visibleIn(context, cycle.id).filter((item) => !CALIBRATED.includes(item.stage)).length;
  return { body: { data: { spread: spreadOf(context, all, cycle.rules), rows: page.data, waiting: all.filter((item) => item.stage === "calibration").length, notReady: early }, meta: page.meta } };
};
const calibrate = (context: Context): Result => {
  requireManage(context.session);
  const item = read(context);
  if (item.personId === context.session.person.id) throw forbidden();
  if (item.stage !== "calibration" || !isLive(context.store, item)) throw invalid({ form: ["This appraisal is not in calibration. Reload the page."] });
  const input = parse(z.object({ score: z.number({ error: "Enter a score from 1 to 5." }).min(1, "Enter a score from 1 to 5.").max(5, "Enter a score from 1 to 5."), reason: longText("Write why the score changes.") }), context.body);
  item.calibration = { score: Math.round(input.score * 100) / 100, reason: input.reason, by: context.session.person.name, at: new Date().toISOString() };
  record(context, item, "Score changed in calibration", true);
  return { status: 204 };
};
const releaseCalibration = (context: Context): Result => {
  const { store, session } = context;
  requireManage(session);
  const cycle = readCycle(context);
  const items = store.appraisals.filter((item) => item.cycleId === cycle.id && item.stage === "calibration" && isLive(store, item));
  if (items.length === 0) throw invalid({ form: ["Nobody is in calibration."] });
  for (const item of items) {
    record(context, item, "Calibration finished");
    moveOn(context, item, "outcome", null);
  }
  return { body: { data: { released: items.length } } };
};

// ---- Reports

function reportItems(context: Context): { cycle: AppraisalCycle; items: MockAppraisal[] } {
  const { store, session, query } = context;
  if (!session.can("appraisal.view")) throw forbidden();
  const cycle = store.appraisalCycles.find((candidate) => candidate.id === (query.get("cycleId") ?? store.appraisalCycles[0].id));
  if (!cycle) throw invalid({ cycleId: ["Choose a cycle."] });
  const inPlace = placeFilter(store, query);
  return { cycle, items: visibleIn(context, cycle.id).filter((item) => inPlace(item) && session.can("appraisal.view", { orgPath: orgPath(store, personOf(store, item).org_node_id) })) };
}
const reportCompletion = (context: Context): Result => {
  const { cycle, items } = reportItems(context);
  const today = todayInLagos();
  const rows = new Map<string, AppraisalCompletion>();
  for (const item of items) {
    const unit = unitOf(context.store, item);
    const row = rows.get(unit.id) ?? { unit, people: 0, stages: {}, finished: 0, overdue: 0 };
    row.people += 1;
    row.stages[item.stage] = (row.stages[item.stage] ?? 0) + 1;
    if (isFinished(item)) row.finished += 1;
    else if (cycle.status === "open" && item.dueDate < today) row.overdue += 1;
    rows.set(unit.id, row);
  }
  return { body: paginate([...rows.values()].sort(byUnit), context.query) };
};
const reportSpread = (context: Context): Result => {
  const { cycle, items } = reportItems(context);
  return { body: paginate(spreadOf(context, items.filter(isFinished), cycle.rules), context.query) };
};
const reportKpis = (context: Context): Result => {
  const rows = new Map<string, KpiAchievement & { total: number }>();
  for (const item of reportItems(context).items.filter(isFinished)) {
    const unit = unitOf(context.store, item);
    for (const kpi of item.kpis) {
      const percent = percentOfTarget(item.agreed!.kpis.find((entry) => entry.id === kpi.id)!.actual, kpi.target, kpi.direction);
      const key = `${unit.id}/${kpi.id}`;
      const row = rows.get(key) ?? { unit, kpiId: kpi.id, kpi: kpi.name, people: 0, averagePercent: 0, total: 0 };
      rows.set(key, { ...row, people: row.people + 1, total: row.total + percent });
    }
  }
  const data = [...rows.values()].map(({ total, ...row }): KpiAchievement => ({ ...row, averagePercent: Math.round(total / row.people) }));
  return { body: paginate(data.sort((a, b) => byUnit(a, b) || a.kpi.localeCompare(b.kpi)), context.query) };
};
const reportTraining = (context: Context): Result => {
  const { store } = context;
  const needs = reportItems(context).items.filter((item) => isFinished(item) && item.recommendations.includes("training"))
    .map((item): TrainingNeed => ({ id: item.id, person: personOf(store, item).name, unit: unitOf(store, item), need: item.trainingNeed }));
  return { body: paginate(needs.sort((a, b) => byUnit(a, b) || a.person.localeCompare(b.person)), context.query) };
};

// ---- Library and settings

const getLibrary = ({ store, session }: Context): Result => {
  requireSettings(session);
  return { body: { data: store.appraisalLibrary } };
};
const isTaken = (list: { id: string; name: string }[], name: string, id: string | undefined) => list.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase());
const newId = () => crypto.randomUUID().slice(0, 8);

const saveKpi = (context: Context): Result => {
  const { store: { appraisalLibrary: library }, session, params, body } = context;
  requireManage(session);
  const input = parse(z.object({
    name: text("Enter a name.").max(80, "Shorten the name to 80 characters or fewer."), measure: text("Enter what it is counted in, for example %.").max(30, "Shorten this to 30 characters or fewer."),
    direction: z.enum(["higher", "lower"], { error: "Choose which result is better." }), active: z.boolean(),
  }), body);
  if (params.id && !library.kpis.some((item) => item.id === params.id)) throw notFound();
  if (isTaken(library.kpis, input.name, params.id)) throw invalid({ name: ["There is already a KPI with this name."] });
  const users = library.templates.filter((template) => template.kpis.some((kpi) => kpi.kpiId === params.id));
  if (!input.active && users.length > 0) throw invalid({ active: [`It is in ${users.map((template) => template.name).join(", ")}. Take it out there first.`] });
  const saved = { id: params.id ?? newId(), ...input, sample: false };
  library.kpis = params.id ? library.kpis.map((item) => (item.id === params.id ? saved : item)) : [...library.kpis, saved];
  return { body: { data: library } };
};
const saveTemplate = (context: Context): Result => {
  const { store: { appraisalLibrary: library }, session, params, body } = context;
  requireManage(session);
  const template = library.templates.find((item) => item.id === params.id);
  if (!template) throw notFound();
  const { kpis } = parse(z.object({ kpis: z.array(z.object({ kpiId: text("Choose a KPI."), target, weight })).min(1, "Keep at least one KPI.") }), body);
  kpis.forEach(({ kpiId }, index) => {
    if (!library.kpis.some((item) => item.id === kpiId && item.active)) throw invalid({ [`kpis.${index}.kpiId`]: ["Choose a KPI that is in use."] });
    if (kpis.findIndex((other) => other.kpiId === kpiId) !== index) throw invalid({ [`kpis.${index}.kpiId`]: ["This KPI is already in the list."] });
  });
  const problem = weightProblem(totalOf(kpis));
  if (problem) throw invalid({ weights: [problem] });
  Object.assign(template, { kpis, sample: false });
  return { body: { data: library } };
};
const saveCompetency = (context: Context): Result => {
  const { store: { appraisalLibrary: library }, session, params, body } = context;
  requireManage(session);
  const input = parse(z.object({
    name: text("Enter a name.").max(80, "Shorten the name to 80 characters or fewer."), levels: z.array(text("Describe this level.")).length(5, "Describe all five levels."),
    categories: z.array(z.enum(["frontline", "supervisor", "manager"])).min(1, "Choose at least one group of staff."),
  }), body);
  if (params.id && !library.competencies.some((item) => item.id === params.id)) throw notFound();
  if (isTaken(library.competencies, input.name, params.id)) throw invalid({ name: ["There is already a competency with this name."] });
  const saved = { id: params.id ?? newId(), ...input, sample: false };
  const next = params.id ? library.competencies.map((item) => (item.id === params.id ? saved : item)) : [...library.competencies, saved];
  const empty = (["frontline", "supervisor", "manager"] as const).find((category) => !next.some((item) => item.categories.includes(category)));
  if (empty) throw invalid({ categories: ["This is the last competency for one group of staff. Give that group another one first."] });
  library.competencies = next;
  return { body: { data: library } };
};

const percent = z.int({ error: "Enter a whole number." }).min(0, "Enter zero or more.");
const settingsSchema = z.object({
  split: z.object({ kpi: percent, competency: percent }).refine((value) => value.kpi + value.competency === 100, "The two parts must total 100%."),
  annualSplit: z.object({ quarters: percent, review: percent }).refine((value) => value.quarters + value.review === 100, "The two parts must total 100%."),
  kpiConversion: z.array(z.object({ fromPercent: percent.max(200), score: z.int().min(1).max(5) })).length(5).refine((steps) => steps[0].fromPercent === 0 && steps.every((step, index) => step.score === index + 1 && (index === 0 || step.fromPercent > steps[index - 1].fromPercent)), "Each score must start above the one before it."),
  ratingBands: z.array(z.object({ from: z.number().min(1).max(5), label: text("Enter a name for each band.") })).min(1).refine((bands) => bands[0].from === 1 && bands.every((band, index) => index === 0 || band.from > bands[index - 1].from), "The first band starts at 1, and each band must start above the one before it."),
  stageDays: z.int({ error: "Enter the number of days." }).min(1, "Enter 1 or more.").max(90, "Enter 90 or fewer."),
}).partial();
/** Saving a figure confirms it, so it is no longer marked as a sample. Open cycles keep the figures they started with. */
const saveSettings = ({ store, session, body }: Context): Result => {
  requireManage(session);
  const settings = store.settings.appraisal as Record<string, { value: unknown; sample: boolean }>;
  for (const [key, value] of Object.entries(parse(settingsSchema, body))) if (value !== undefined) settings[key] = { value, sample: false };
  return { body: { data: store.settings.appraisal satisfies Settings["appraisal"] } };
};
const getOpeningInfo = ({ store, session }: Context): Result => {
  requireSettings(session);
  const today = todayInLagos();
  return { body: { data: { year: Number(today.slice(0, 4)), quarter: quarterOf(today), people: store.people.filter((person) => canBeAppraised(store, person)).length } } };
};

export const appraisalRoutes: MockRoute[] = [
  { method: "GET", path: "/appraisals/mine", handle: listMine },
  { method: "GET", path: "/appraisals/team", handle: listTeam },
  { method: "GET", path: "/appraisals/overdue", handle: listOverdue },
  { method: "GET", path: "/appraisals/reports/completion", handle: reportCompletion },
  { method: "GET", path: "/appraisals/reports/spread", handle: reportSpread },
  { method: "GET", path: "/appraisals/reports/kpis", handle: reportKpis },
  { method: "GET", path: "/appraisals/reports/training", handle: reportTraining },
  { method: "GET", path: "/appraisals/:id", handle: getOne },
  { method: "POST", path: "/appraisals/:id/goals", handle: setGoals },
  { method: "POST", path: "/appraisals/:id/goals-decision", handle: decideGoals },
  { method: "POST", path: "/appraisals/:id/self-review", handle: sendSelfReview },
  { method: "POST", path: "/appraisals/:id/manager-review", handle: shareManagerReview },
  { method: "POST", path: "/appraisals/:id/meeting", handle: recordMeeting },
  { method: "POST", path: "/appraisals/:id/response", handle: respond },
  { method: "POST", path: "/appraisals/:id/second-review", handle: secondReview },
  { method: "POST", path: "/appraisals/:id/appeal", handle: sendAppeal },
  { method: "POST", path: "/appraisals/:id/appeal-decision", handle: decideAppeal },
  { method: "PUT", path: "/appraisals/:id/calibration", handle: calibrate },
  { method: "GET", path: "/staff/:id/appraisals", handle: listForPerson },
  { method: "GET", path: "/appraisal-cycles", handle: listCycles },
  { method: "GET", path: "/appraisal-cycles/opening", handle: getOpeningInfo },
  { method: "POST", path: "/appraisal-cycles", handle: openCycle },
  { method: "POST", path: "/appraisal-cycles/:id/close", handle: closeCycle },
  { method: "GET", path: "/appraisal-cycles/:id/calibration", handle: getCalibration },
  { method: "POST", path: "/appraisal-cycles/:id/release", handle: releaseCalibration },
  { method: "GET", path: "/appraisal-library", handle: getLibrary },
  { method: "POST", path: "/appraisal-library/kpis", handle: saveKpi },
  { method: "PUT", path: "/appraisal-library/kpis/:id", handle: saveKpi },
  { method: "PUT", path: "/appraisal-library/templates/:id", handle: saveTemplate },
  { method: "POST", path: "/appraisal-library/competencies", handle: saveCompetency },
  { method: "PUT", path: "/appraisal-library/competencies/:id", handle: saveCompetency },
  { method: "PATCH", path: "/settings/appraisal", handle: saveSettings },
];
