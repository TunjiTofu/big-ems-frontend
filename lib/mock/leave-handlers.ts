import { z } from "zod";
import type { AwayPerson, LeaveCalendar, LeaveFormInfo, LeaveInput, LeaveLiability, LeavePlan, LeavePlanEntry, LeaveTaken, PersonChoice, Settings, TeamLeaveBalance } from "@/lib/api/types";
import { type CalendarDate, addDays, isCalendarDate, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange } from "@/lib/format";
import { isWithin } from "@/lib/permissions";
import { previewRoute } from "@/lib/mock/approval-engine";
import { type Context, type MockRoute, type Result, type Session, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { readRequest } from "@/lib/mock/inbox-handlers";
import { type MockLeave, actionsFor, balancesOf, daysUsed, isAway, isLeave, lastDayOf, leaveRequests, returnOf, statusOf, toLeaveItem, typeName } from "@/lib/mock/leave";
import { notify } from "@/lib/mock/notify";
import { holdsRole } from "@/lib/mock/roles";
import { type LeaveInfo, awayIn, cancelRequest, countDays, currentStep, holderOf, sendAgain, shortDatesFor, startRequest, toDetail } from "@/lib/mock/requests";
import type { MockPerson } from "@/lib/mock/seed/people";
import { type MockLeavePlan, planYearOf } from "@/lib/mock/seed/personal";
import { type MockStore, findNode, findPerson, nearest, orgPath, toRef } from "@/lib/mock/store";
import { type LeaveField, checkLeaveRequest } from "@/modules/leave/request-rules";

const calendarDate = (message: string) => text(message).refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.");
const unitOf = (store: MockStore, nodeId: string) => nearest(store, nodeId, ["unit", "office"]);

/** Turns `?orgNodeId=` into a test for whether a place is inside it. */
function placeFilter(store: MockStore, query: URLSearchParams) {
  const nodeId = query.get("orgNodeId");
  const within = nodeId ? findNode(store, nodeId)?.path : undefined;
  if (nodeId && !within) throw invalid({ orgNodeId: ["Choose a unit."] });
  return (orgNodeId: string) => !within || isWithin(orgPath(store, orgNodeId), within);
}
const seesLeaveAt = (store: MockStore, { can }: Session, orgNodeId: string) => can("leave.view", { orgPath: orgPath(store, orgNodeId) });

// ---- My balances and the request form

const listMyBalances = ({ store, session }: Context): Result => {
  if (!session.can("leave.create")) throw forbidden();
  return { body: { data: balancesOf(store, session.person.id) } };
};

const BOOKED = ["awaiting_approval", "returned", "approved"];

function formInfoFor(store: MockStore, person: MockPerson, exceptId?: string): LeaveFormInfo {
  const { leave, calendar } = store.settings;
  const week = calendar.workingWeek.value;
  return {
    types: leave.types.value,
    balances: balancesOf(store, person.id, exceptId),
    isReliefRequired: findNode(store, person.org_node_id)?.shiftBased ?? false,
    certificateAfterDays: leave.certificateAfterDays.value,
    sample: leave.types.sample || leave.certificateAfterDays.sample,
    workingWeek: week[unitOf(store, person.org_node_id)?.id ?? "default"] ?? week.default,
    holidays: calendar.publicHolidays.value,
    booked: leaveRequests(store)
      .filter((request) => request.requesterId === person.id && request.id !== exceptId && BOOKED.includes(request.status) && lastDayOf(request.info) >= request.info.start)
      .map((request) => ({ id: request.id, start: request.info.start, end: lastDayOf(request.info) })),
  };
}

const getFormInfo = ({ store, session, query }: Context): Result => {
  if (!session.can("leave.create")) throw forbidden();
  return { body: { data: formInfoFor(store, session.person, query.get("requestId") ?? undefined) } };
};

/** People in the same unit can cover for each other. */
function mayCover(store: MockStore, person: MockPerson, other: MockPerson | undefined): other is MockPerson {
  return other !== undefined && other.id !== person.id && other.staffNo !== null && other.status === "active" && unitOf(store, other.org_node_id)?.id === unitOf(store, person.org_node_id)?.id;
}
const listReliefOfficers = ({ store, session, query }: Context): Result => {
  if (!session.can("leave.create")) throw forbidden();
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const people = store.people
    .filter((person) => mayCover(store, session.person, person) && `${person.name} ${person.staffNo}`.toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map<PersonChoice>(({ id, name, staffNo, jobTitle, org_node_id }) => ({ id, name, staffNo, jobTitle, unit: findNode(store, org_node_id)!.name }));
  return { body: paginate(people, query) };
};

const inputSchema = z.object({
  typeId: z.string().default(""),
  start: z.string().refine(isCalendarDate).nullable().catch(null),
  end: z.string().refine(isCalendarDate).nullable().catch(null),
  reason: z.string().trim().default(""),
  reliefOfficerId: z.string().nullable().default(null),
  contact: z.string().trim().default(""),
  attachments: z.array(z.object({ id: z.string(), name: z.string() })).max(5).default([]),
});

/** Checks a request with the same rules as the form, then what only the server knows. */
function readInput({ store, session: { person }, body }: Context, exceptId?: string): LeaveInfo {
  const values = parse(inputSchema, body);
  const { errors, days } = checkLeaveRequest(values, formInfoFor(store, person, exceptId), todayInLagos());
  const names = Object.keys(errors) as LeaveField[];
  if (names.length > 0) throw invalid(Object.fromEntries(names.map((name) => [name, [errors[name]!]])));
  const { typeId, start, end, reason, contact, reliefOfficerId, attachments } = values as LeaveInput;
  if (reliefOfficerId) {
    const officer = findPerson(store, reliefOfficerId);
    if (!mayCover(store, person, officer)) throw invalid({ reliefOfficerId: ["This person cannot cover for you. Choose someone else in your unit."] });
    if (leaveRequests(store).some((request) => isAway(request) && request.requesterId === officer.id && request.info.start <= end && lastDayOf(request.info) >= start)) {
      throw invalid({ reliefOfficerId: [`${officer.name} is away on some of these dates. Choose someone else.`] });
    }
  }
  const route = previewRoute(store, { module: "leave", orgNodeId: person.org_node_id, requesterId: person.id, requestType: typeId, days: days!.workingDays });
  if (!route?.canSubmit) throw invalid({ form: [route?.problem ?? "No approval rule covers this request. Ask BIG ICT to add one."] });
  return { kind: "leave", typeId, start, end, reason: reason || null, contact: contact || null, reliefOfficerId, attachments, recall: null, returnedOn: null, returnConfirmedById: null };
}

const tellApprover = (store: MockStore, request: MockLeave) =>
  notify(store, holderOf(store, request, currentStep(request)!)!, "approval_waiting", `Leave request ${request.id} needs your approval`, `/approvals?item=${request.id}`);

const addRequest = (context: Context): Result => {
  const { store, session } = context;
  if (!session.can("leave.create")) throw forbidden();
  const info = readInput(context);
  const highest = Math.max(0, ...leaveRequests(store).map((request) => Number(request.id.slice(3))));
  const request = startRequest(store, {
    id: `LV-${String(highest + 1).padStart(4, "0")}`,
    org_node_id: session.person.org_node_id, requesterId: session.person.id, submittedAt: new Date().toISOString(), amount: null, info,
  }) as MockLeave;
  store.requests.push(request);
  store.drafts.delete(`${session.person.id}/leave`);
  tellApprover(store, request);
  return { status: 201, body: { data: toDetail(store, request, session) } };
};

// ---- What happens to one request

function readLeave(context: Context): MockLeave {
  const request = readRequest(context);
  if (!isLeave(request)) throw notFound();
  return request;
}
function requireAction(context: Context, request: MockLeave, action: ReturnType<typeof actionsFor>[number]) {
  if (!actionsFor(context.store, request, context.session).includes(action)) throw forbidden();
}
const answer = ({ store, session }: Context, request: MockLeave): Result => ({ body: { data: toDetail(store, request, session) } });

const resendRequest = (context: Context): Result => {
  const { store, session } = context;
  const request = readLeave(context);
  requireAction(context, request, "edit");
  sendAgain(store, request, { info: readInput(context, request.id) }, new Date().toISOString());
  store.drafts.delete(`${session.person.id}/leave-${request.id}`);
  tellApprover(store, request);
  return answer(context, request);
};

const cancelLeave = (context: Context): Result => {
  const { store, session } = context;
  const request = readLeave(context);
  requireAction(context, request, "cancel");
  const step = currentStep(request);
  const told = new Set([...request.steps.flatMap((item) => item.actedById ?? []), ...(step ? [holderOf(store, request, step)!] : [])]);
  if (request.status === "approved" && request.info.reliefOfficerId) told.add(request.info.reliefOfficerId);
  cancelRequest(request);
  for (const personId of told) {
    const isRelief = personId === request.info.reliefOfficerId;
    notify(store, personId, "leave_update", isRelief ? `You no longer cover for ${session.person.name}` : `Leave request ${request.id} was cancelled`, isRelief ? "/leave/calendar" : `/leave/${request.id}`);
  }
  return answer(context, request);
};

const groupHr = (store: MockStore) => store.people.filter((person) => person.status === "active" && holdsRole(store, person, "group_hr"));

const confirmReturn = (context: Context): Result => {
  const { store, session, body } = context;
  const request = readLeave(context);
  requireAction(context, request, "resume");
  const { returnedOn } = parse(z.object({ returnedOn: calendarDate("Enter the first day back at work.") }), body);
  const today = todayInLagos();
  if (returnedOn > today) throw invalid({ returnedOn: ["This date is still to come. Choose today or earlier."] });
  if (returnedOn <= lastDayOf(request.info)) throw invalid({ returnedOn: [`The leave ran until ${formatDate(lastDayOf(request.info))}. Choose a later date.`] });
  Object.assign(request.info, { returnedOn, returnConfirmedById: session.person.id });
  const lateDays = returnOf(store, request)!.lateDays;
  if (lateDays > 0) for (const person of groupHr(store)) notify(store, person.id, "leave_update", `Late return from leave: request ${request.id}`, `/leave/${request.id}`);
  return answer(context, request);
};

const recall = (context: Context): Result => {
  const { store, session, body } = context;
  const request = readLeave(context);
  requireAction(context, request, "recall");
  const { returnOn, reason } = parse(z.object({ returnOn: calendarDate("Enter the day they return to work."), reason: text("Write why they are needed back.").max(500, "Shorten the reason to 500 characters or fewer.") }), body);
  const { info } = request;
  if (returnOn <= todayInLagos()) throw invalid({ returnOn: ["Give them notice. Choose tomorrow or later."] });
  if (returnOn > lastDayOf(info)) throw invalid({ returnOn: [`The leave ends on ${formatDate(lastDayOf(info))}. Choose that date or earlier.`] });
  const creditedDays = countDays(store, request.org_node_id, returnOn, lastDayOf(info)).workingDays;
  if (creditedDays === 0) throw invalid({ returnOn: ["No working days are left from this date. Choose an earlier one."] });
  info.recall = { by: session.person.name, at: new Date().toISOString(), returnOn, reason, creditedDays };
  notify(store, request.requesterId, "leave_update", `You are asked back from leave on ${formatDate(returnOn)}`, `/leave/${request.id}`);
  for (const person of groupHr(store)) if (person.id !== session.person.id) notify(store, person.id, "leave_update", `Leave request ${request.id} was shortened by a recall`, `/leave/${request.id}`);
  return answer(context, request);
};

// ---- Lists

const listRequests = ({ store, session, query }: Context): Result => {
  const isTeam = query.get("scope") === "team";
  if (!session.can(isTeam ? "leave.view" : "leave.create")) throw forbidden();
  const inPlace = placeFilter(store, query);
  const status = query.get("status");
  const type = query.get("type");
  const isLate = query.get("late") === "true";
  const items = leaveRequests(store)
    .filter((request) => (isTeam ? request.requesterId !== session.person.id && seesLeaveAt(store, session, request.org_node_id) && inPlace(request.org_node_id) : request.requesterId === session.person.id))
    .filter((request) => (!status || statusOf(request) === status) && (!type || request.info.typeId === type))
    .filter((request) => !isLate || (request.info.returnedOn === null && (returnOf(store, request)?.lateDays ?? 0) > 0))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .map((request) => toLeaveItem(store, request));
  return { body: paginate(items, query) };
};

const toAway = (store: MockStore, { requesterId, org_node_id, info }: MockLeave): AwayPerson => ({
  ...toRef(store, requesterId)!, unit: findNode(store, org_node_id)!.name, start: info.start, end: lastDayOf(info),
});
const awayBetween = (store: MockStore, from: CalendarDate, to: CalendarDate, isShown: (orgNodeId: string) => boolean) =>
  leaveRequests(store)
    .filter((request) => isAway(request) && request.info.start <= to && lastDayOf(request.info) >= from && isShown(request.org_node_id))
    .map((request) => toAway(store, request))
    .sort((a, b) => a.start.localeCompare(b.start));

const listAway = ({ store, session, query }: Context): Result => {
  if (!session.can("leave.view")) throw forbidden();
  const { from, to } = parse(z.object({ from: calendarDate("Choose a start date."), to: calendarDate("Choose an end date.") }), Object.fromEntries(query));
  const inPlace = placeFilter(store, query);
  return { body: paginate(awayBetween(store, from, to, (nodeId) => seesLeaveAt(store, session, nodeId) && inPlace(nodeId)), query) };
};

/** Managers see everyone in their scope. Other staff see their own department. Nobody sees the type of leave here. */
const getCalendar = ({ store, session, query }: Context): Result => {
  const seesTeam = session.can("leave.view");
  if (!seesTeam && !session.can("leave.create")) throw forbidden();
  const { month } = parse(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month.") }), Object.fromEntries(query));
  const inPlace = placeFilter(store, query);
  const first = `${month}-01`;
  const last = addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1);
  const ownNode = session.person.org_node_id;
  const isShown = (nodeId: string) => (seesTeam ? seesLeaveAt(store, session, nodeId) && inPlace(nodeId) : nodeId === ownNode);
  const week = store.settings.calendar.workingWeek.value;
  const placeId = seesTeam ? query.get("orgNodeId") : ownNode;
  const calendar: LeaveCalendar = {
    place: placeId ? findNode(store, placeId)!.name : "Everyone you can see",
    workingWeek: week[(placeId && unitOf(store, placeId)?.id) || "default"] ?? week.default,
    holidays: store.settings.calendar.publicHolidays.value.filter((holiday) => holiday.date >= first && holiday.date <= last),
    people: awayBetween(store, first, last, isShown),
  };
  return { body: { data: calendar } };
};

// ---- The yearly plan

function toPlanEntry(store: MockStore, plan: MockLeavePlan, session: Session): LeavePlanEntry {
  const person = findPerson(store, plan.personId)!;
  const { start, end } = plan;
  const planned = store.leavePlans
    .filter((other) => other.personId !== plan.personId && other.status !== "change_requested" && findPerson(store, other.personId)?.org_node_id === person.org_node_id && other.start <= end && other.end >= start)
    .map(({ personId, start: from, end: to }) => ({ personId, start: from, end: to }));
  const away = [...awayIn(store, { org_node_id: person.org_node_id, requesterId: person.id }, start, end), ...planned];
  return {
    id: plan.id, start, end, status: plan.status, comment: plan.comment,
    person: { id: person.id, name: person.name },
    department: findNode(store, person.org_node_id)!.name,
    workingDays: countDays(store, person.org_node_id, start, end).workingDays,
    decidedBy: toRef(store, plan.decidedById)?.name ?? null,
    clashes: away.map(({ personId, ...dates }) => ({ name: toRef(store, personId)!.name, ...dates })),
    shortDates: shortDatesFor(store, person.org_node_id, start, end, away).shortDates,
    isMine: person.id === session.person.id,
    canDecide: person.id !== session.person.id && session.can("leave.approve", { orgPath: orgPath(store, person.org_node_id) }),
  };
}

const getPlan = ({ store, session, query }: Context): Result => {
  if (!session.can("leave.create") && !session.can("leave.view")) throw forbidden();
  const year = Number(query.get("year") ?? planYearOf(todayInLagos()));
  if (!Number.isInteger(year)) throw invalid({ year: ["Choose a year."] });
  const inPlace = placeFilter(store, query);
  const me = session.person.id;
  const entries = store.leavePlans
    .filter((plan) => {
      const nodeId = findPerson(store, plan.personId)!.org_node_id;
      return plan.start.startsWith(String(year)) && (plan.personId === me || (seesLeaveAt(store, session, nodeId) && inPlace(nodeId)));
    })
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((plan) => toPlanEntry(store, plan, session));
  const annual = balancesOf(store, me).find((balance) => balance.typeId === "annual");
  const plan: LeavePlan = {
    year, entries,
    plannedDays: entries.filter((entry) => entry.isMine && entry.status !== "change_requested").reduce((total, entry) => total + entry.workingDays, 0),
    annualDays: annual?.entitled ?? null,
    sample: annual?.sample ?? false,
  };
  return { body: { data: plan } };
};

const addPlan = ({ store, session, body }: Context): Result => {
  if (!session.can("leave.create")) throw forbidden();
  const { start, end } = parse(z.object({ start: calendarDate("Enter a start date."), end: calendarDate("Enter an end date.") }), body);
  const { person } = session;
  const today = todayInLagos();
  if (start < today) throw invalid({ start: [`The start date is in the past. Choose ${formatDate(today)} or later.`] });
  if (end < start) throw invalid({ end: ["The end date is before the start date. Choose a later end date."] });
  if (start.slice(0, 4) !== end.slice(0, 4)) throw invalid({ end: ["Plan one year at a time. Add the days in the next year separately."] });
  if (countDays(store, person.org_node_id, start, end).workingDays === 0) throw invalid({ end: ["There are no working days between these dates. Choose other dates."] });
  const overlap = store.leavePlans.find((plan) => plan.personId === person.id && plan.start <= end && plan.end >= start);
  if (overlap) throw invalid({ start: [`These dates overlap your plan for ${formatDateRange(overlap.start, overlap.end)}. Choose other dates, or remove that plan first.`] });
  const plan: MockLeavePlan = { id: `PL-${crypto.randomUUID().slice(0, 8)}`, personId: person.id, start, end, status: "proposed", comment: null, decidedById: null };
  store.leavePlans.push(plan);
  return { status: 201, body: { data: toPlanEntry(store, plan, session) } };
};

const removePlan = ({ store, session, params }: Context): Result => {
  const plan = store.leavePlans.find((item) => item.id === params.id && item.personId === session.person.id);
  if (!plan) throw forbidden();
  store.leavePlans = store.leavePlans.filter((item) => item !== plan);
  return { status: 204 };
};

const decidePlan = ({ store, session, params, body }: Context): Result => {
  const plan = store.leavePlans.find((item) => item.id === params.id);
  if (!plan || !toPlanEntry(store, plan, session).canDecide) throw forbidden();
  const { action, comment } = parse(z.object({ action: z.enum(["agree", "ask_change"], { error: "Choose agree or ask for other dates." }), comment: z.string().trim().max(500, "Shorten the comment to 500 characters or fewer.").default("") }), body);
  if (action === "ask_change" && !comment) throw invalid({ comment: ["Write a comment that says why, or which dates would work."] });
  Object.assign(plan, { status: action === "agree" ? "agreed" : "change_requested", comment: comment || null, decidedById: session.person.id });
  const dates = formatDateRange(plan.start, plan.end);
  notify(store, plan.personId, "leave_update", action === "agree" ? `Your leave plan for ${dates} is agreed` : `Please choose other dates than ${dates} in your leave plan`, `/leave/plan?year=${plan.start.slice(0, 4)}`);
  return { body: { data: toPlanEntry(store, plan, session) } };
};

// ---- Team balances and reports

function teamOf({ store, session, query }: Context) {
  if (!session.can("leave.view")) throw forbidden();
  const inPlace = placeFilter(store, query);
  return store.people.filter((person) => person.staffNo !== null && person.status === "active" && seesLeaveAt(store, session, person.org_node_id) && inPlace(person.org_node_id));
}

const listTeamBalances = (context: Context): Result => {
  const { store, query } = context;
  const people = teamOf(context)
    .map<TeamLeaveBalance>((person) => {
      const balances = balancesOf(store, person.id);
      return {
        id: person.id, name: person.name, department: findNode(store, person.org_node_id)!.name, unit: unitOf(store, person.org_node_id)?.name ?? "",
        balances, takenDays: balances.reduce((total, balance) => total + balance.taken, 0),
      };
    })
    .filter((person) => query.get("noLeave") !== "true" || person.takenDays === 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { body: paginate(people, query) };
};

const reportTaken = (context: Context): Result => {
  const { store, session, query } = context;
  if (!session.can("leave.view")) throw forbidden();
  const inPlace = placeFilter(store, query);
  const rows = new Map<string, LeaveTaken>();
  for (const request of leaveRequests(store)) {
    if (request.status !== "approved" || !seesLeaveAt(store, session, request.org_node_id) || !inPlace(request.org_node_id)) continue;
    const unit = unitOf(store, request.org_node_id)!;
    const { typeId } = request.info;
    const key = `${unit.id}/${typeId}`;
    const row = rows.get(key) ?? { unit, typeId, leaveType: typeName(store, typeId), requests: 0, days: 0 };
    rows.set(key, { ...row, requests: row.requests + 1, days: row.days + daysUsed(store, request) });
  }
  return { body: paginate([...rows.values()].sort((a, b) => a.unit.name.localeCompare(b.unit.name) || a.leaveType.localeCompare(b.leaveType)), query) };
};

/** Annual days people have earned and not used. */
const reportLiability = (context: Context): Result => {
  const { store, query } = context;
  const rows = new Map<string, LeaveLiability>();
  for (const person of teamOf(context)) {
    const unit = unitOf(store, person.org_node_id)!;
    const row = rows.get(unit.id) ?? { unit, people: 0, days: 0 };
    const annual = balancesOf(store, person.id).find((balance) => balance.typeId === "annual");
    rows.set(unit.id, { ...row, people: row.people + 1, days: row.days + Math.max(0, annual?.remaining ?? 0) });
  }
  return { body: paginate([...rows.values()].sort((a, b) => b.days - a.days), query) };
};

// ---- Settings

const wholeDays = (message: string) => z.int({ error: message }).min(0, message).max(366, "Enter 366 or fewer.");
const leaveSettings = z.object({
  types: z.array(z.object({
    id: z.string().min(1),
    name: text("Enter a name for each type."),
    balance: z.enum(["grade", "fixed", "none"]),
    yearlyDays: wholeDays("Enter the days in a year.").nullable(),
    allowsOverBalance: z.boolean(), needsReason: z.boolean(), needsCertificate: z.boolean(), allowsPastDates: z.boolean(),
  }).refine((type) => type.balance !== "fixed" || type.yearlyDays !== null, { message: "Enter the days in a year.", path: ["yearlyDays"] })).min(1, "Keep at least one type of leave."),
  entitlements: z.array(z.object({ grade: z.string().min(1), annualDays: wholeDays("Enter the days for each grade.") })),
  carryOverDays: wholeDays("Enter the days a person can carry over."),
  certificateAfterDays: wholeDays("Enter the number of days."),
  minimumStaffing: z.record(z.string(), wholeDays("Enter the number of people.")).refine((value) => "default" in value, "Enter a number for every other department."),
}).partial();
const calendarSettings = z.object({
  publicHolidays: z.array(z.object({ date: calendarDate("Enter the date of each holiday."), name: text("Enter a name for each holiday.") }))
    .refine((holidays) => new Set(holidays.map((holiday) => holiday.date)).size === holidays.length, "Two holidays have the same date. Remove one."),
  workingWeek: z.record(z.string(), z.array(z.int().min(1).max(7)).min(1, "Choose at least one working day.")).refine((value) => "default" in value, "Set a working week for every other unit."),
}).partial();

/** Saving a figure confirms it, so it is no longer marked as a sample. */
const saveSettings = (group: "leave" | "calendar") => ({ store, session, body }: Context): Result => {
  if (!session.can("leave.settings.edit")) throw forbidden();
  const changes: Record<string, unknown> = parse<Record<string, unknown>>(group === "leave" ? leaveSettings : calendarSettings, body);
  const saved = store.settings[group] as Record<string, { value: unknown; sample: boolean }>;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    saved[key] = { value: key === "publicHolidays" ? [...(value as { date: string }[])].sort((a, b) => a.date.localeCompare(b.date)) : value, sample: false };
  }
  return { body: { data: store.settings[group] satisfies Settings["leave"] | Settings["calendar"] } };
};

export const leaveRoutes: MockRoute[] = [
  { method: "GET", path: "/leave/balances", handle: listMyBalances },
  { method: "GET", path: "/leave/form", handle: getFormInfo },
  { method: "GET", path: "/leave/relief-officers", handle: listReliefOfficers },
  { method: "GET", path: "/leave/requests", handle: listRequests },
  { method: "POST", path: "/leave/requests", handle: addRequest },
  { method: "PUT", path: "/leave/requests/:id", handle: resendRequest },
  { method: "POST", path: "/leave/requests/:id/cancel", handle: cancelLeave },
  { method: "POST", path: "/leave/requests/:id/return", handle: confirmReturn },
  { method: "POST", path: "/leave/requests/:id/recall", handle: recall },
  { method: "GET", path: "/leave/away", handle: listAway },
  { method: "GET", path: "/leave/calendar", handle: getCalendar },
  { method: "GET", path: "/leave/plan", handle: getPlan },
  { method: "POST", path: "/leave/plan", handle: addPlan },
  { method: "DELETE", path: "/leave/plan/:id", handle: removePlan },
  { method: "POST", path: "/leave/plan/:id/decision", handle: decidePlan },
  { method: "GET", path: "/leave/team/balances", handle: listTeamBalances },
  { method: "GET", path: "/leave/reports/taken", handle: reportTaken },
  { method: "GET", path: "/leave/reports/liability", handle: reportLiability },
  { method: "PATCH", path: "/settings/leave", handle: saveSettings("leave") },
  { method: "PATCH", path: "/settings/calendar", handle: saveSettings("calendar") },
];
