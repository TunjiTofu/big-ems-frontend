import { z } from "zod";
import type { ApprovalModule, ApproverChoice, Delegation, Notice, Notification, PersonChoice } from "@/lib/api/types";
import { isCalendarDate, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange } from "@/lib/format";
import { type Permission, isWithin } from "@/lib/permissions";
import { type Context, type MockRoute, type Result, type Session, forbidden, grantsFor, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { notificationSettings, notify } from "@/lib/mock/notify";
import { holdsRole } from "@/lib/mock/roles";
import type { MockDelegation, MockNotification } from "@/lib/mock/seed/personal";
import type { MockPerson } from "@/lib/mock/seed/people";
import { type MockStore, findNode, findPerson, nearest, orgPath, toRef } from "@/lib/mock/store";

const APPROVE: [ApprovalModule, Permission][] = [["leave", "leave.approve"], ["requisition", "requisition.approve"], ["voucher", "voucher.approve"]];
/** The types of request a person approves in their own right. */
function approvesOf(store: MockStore, person: MockPerson): ApprovalModule[] {
  const held = new Set(grantsFor(store, person).map((grant) => grant.permission));
  return APPROVE.filter(([, permission]) => held.has(permission)).map(([module]) => module);
}
/** The API never says whose record it is: it is always the signed-in person's. */
function omitPerson<T extends { personId: string }>(item: T): Omit<T, "personId"> {
  const copy: Partial<T> = { ...item };
  delete copy.personId;
  return copy as Omit<T, "personId">;
}

// ---- Notifications

/** Newest day first, and unread first within each day. */
function byDay(a: MockNotification, b: MockNotification) {
  const day = todayInLagos(new Date(b.at)).localeCompare(todayInLagos(new Date(a.at)));
  return day || Number(a.read) - Number(b.read) || b.at.localeCompare(a.at);
}
const listNotifications = ({ store, session, query }: Context): Result => ({
  body: paginate(store.notifications.filter((item) => item.personId === session.person.id).sort(byDay).map<Notification>(omitPerson), query),
});
const readNotification = ({ store, session, params }: Context): Result => {
  const item = store.notifications.find((candidate) => candidate.id === params.id && candidate.personId === session.person.id);
  if (!item) throw notFound();
  item.read = true;
  return { status: 204 };
};
const readAllNotifications = ({ store, session }: Context): Result => {
  for (const item of store.notifications) if (item.personId === session.person.id) item.read = true;
  return { status: 204 };
};

const getPreferences = ({ store, session }: Context): Result => ({ body: { data: { sms: store.smsPeople.has(session.person.id) } } });
const savePreferences = ({ store, session, body }: Context): Result => {
  const { sms } = parse(z.object({ sms: z.boolean() }), body);
  if (sms) store.smsPeople.add(session.person.id);
  else store.smsPeople.delete(session.person.id);
  return { body: { data: { sms } } };
};

const getNotificationSettings = ({ store, session }: Context): Result => {
  if (!session.can("system.settings.view")) throw forbidden();
  return { body: { data: notificationSettings(store) } };
};
const saveNotificationSettings = ({ store, session, body }: Context): Result => {
  if (!session.can("system.settings.edit")) throw forbidden();
  const { settings } = parse(z.object({ settings: z.array(z.object({ event: z.string(), enabled: z.boolean() })) }), body);
  for (const { event } of notificationSettings(store)) {
    const change = settings.find((item) => item.event === event);
    if (change?.enabled) store.disabledEvents.delete(event);
    else if (change) store.disabledEvents.add(event);
  }
  return { body: { data: notificationSettings(store) } };
};

// ---- Delegation

const toDelegation = (store: MockStore, item: MockDelegation): Delegation => {
  const describe = (personId: string) => {
    const { id, name, jobTitle } = findPerson(store, personId)!;
    return { id, name, jobTitle };
  };
  const { id, startDate, endDate, modules } = item;
  return { id, startDate, endDate, modules, approver: describe(item.personId), deputy: describe(item.deputyId), state: startDate <= todayInLagos() ? "active" : "planned" };
};
const currentDelegations = (store: MockStore, personId?: string) =>
  store.delegations
    .filter((item) => (personId === undefined || item.personId === personId) && item.endDate >= todayInLagos())
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

/**
 * Only Group HR and the Group MD assign or end deputies, for every approver (docs/DECISIONS.md).
 * The permission has no scope check: university signatories sit outside BIG's part of the tree and need deputies too.
 */
function requireManager({ can }: Session) {
  if (!can("delegation.manage")) throw forbidden();
}

const isApprover = (store: MockStore, person: MockPerson | undefined): person is MockPerson =>
  person !== undefined && person.status === "active" && approvesOf(store, person).length > 0;

/** BIG staff stand in for BIG staff, and university people for university people. */
function mayBeDeputy(store: MockStore, approver: MockPerson, other: MockPerson | undefined): other is MockPerson {
  const root = (person: MockPerson) => orgPath(store, person.org_node_id).split(".")[0];
  return other !== undefined && other.id !== approver.id && other.status === "active" && root(other) === root(approver);
}

function searchPeople(store: MockStore, query: URLSearchParams, isWanted: (person: MockPerson) => boolean) {
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  return store.people
    .filter((person) => isWanted(person) && `${person.name} ${person.staffNo ?? ""}`.toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name));
}
const toChoice = (store: MockStore, { id, name, staffNo, jobTitle, org_node_id }: MockPerson): PersonChoice => ({
  id, name, staffNo, jobTitle, unit: nearest(store, org_node_id, ["unit", "office", "school", "university"])?.name ?? "",
});

const listApprovers = ({ store, session, query }: Context): Result => {
  requireManager(session);
  const people = searchPeople(store, query, (person) => isApprover(store, person));
  return { body: paginate(people.map<ApproverChoice>((person) => ({ ...toChoice(store, person), modules: approvesOf(store, person) })), query) };
};
const listDeputies = ({ store, session, query }: Context): Result => {
  requireManager(session);
  const approver = findPerson(store, query.get("approverId") ?? "");
  if (!isApprover(store, approver)) throw invalid({ approverId: ["Choose the approver first."] });
  return { body: paginate(searchPeople(store, query, (person) => mayBeDeputy(store, approver, person)).map((person) => toChoice(store, person)), query) };
};
const listDelegations = ({ store, session, query }: Context): Result => {
  requireManager(session);
  return { body: paginate(currentDelegations(store).map((item) => toDelegation(store, item)), query) };
};
const listMyDelegations = ({ store, session, query }: Context): Result => {
  if (!isApprover(store, session.person)) throw forbidden();
  return { body: paginate(currentDelegations(store, session.person.id).map((item) => toDelegation(store, item)), query) };
};

const calendarDate = (message: string) => text(message).refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.");
const addDelegation = ({ store, session, body }: Context): Result => {
  requireManager(session);
  const { approverId, ...input } = parse(
    z.object({
      approverId: text("Choose the approver who needs a deputy."),
      deputyId: text("Choose a deputy."),
      startDate: calendarDate("Enter a start date."),
      endDate: calendarDate("Enter an end date."),
      modules: z.array(z.enum(["leave", "requisition", "voucher"])).min(1, "Choose at least one type of request."),
    }),
    body,
  );
  const approver = findPerson(store, approverId);
  if (!isApprover(store, approver)) throw invalid({ approverId: ["This person does not approve requests. Choose someone else."] });
  const deputy = findPerson(store, input.deputyId);
  if (!mayBeDeputy(store, approver, deputy)) throw invalid({ deputyId: [`This person cannot be the deputy for ${approver.name}. Choose someone else.`] });
  const today = todayInLagos();
  if (input.startDate < today) throw invalid({ startDate: [`The start date is in the past. Choose ${formatDate(today)} or later.`] });
  if (input.endDate < input.startDate) throw invalid({ endDate: ["The end date is before the start date. Choose a later end date."] });
  const approves = approvesOf(store, approver);
  if (!input.modules.every((module) => approves.includes(module))) throw invalid({ modules: [`${approver.name} does not approve all of these. Choose again.`] });
  const clash = currentDelegations(store, approver.id).find(
    (item) => item.startDate <= input.endDate && item.endDate >= input.startDate && item.modules.some((module) => input.modules.includes(module)),
  );
  if (clash) {
    throw invalid({ startDate: [`${toRef(store, clash.deputyId)!.name} is already the deputy on ${formatDateRange(clash.startDate, clash.endDate)}. Choose other dates, or end that first.`] });
  }
  const item: MockDelegation = { id: crypto.randomUUID(), personId: approver.id, ...input };
  store.delegations.push(item);
  const dates = formatDateRange(input.startDate, input.endDate);
  notify(store, deputy.id, "delegation", `You are the deputy for ${approver.name}, ${dates}`, "/approvals");
  if (approver.id !== session.person.id) notify(store, approver.id, "delegation", `${deputy.name} is your deputy, ${dates}`, "/profile#deputy");
  return { status: 201, body: { data: toDelegation(store, item) } };
};
const endDelegation = ({ store, session, params }: Context): Result => {
  requireManager(session);
  const item = store.delegations.find((candidate) => candidate.id === params.id);
  if (!item) throw notFound();
  store.delegations = store.delegations.filter((candidate) => candidate !== item);
  notify(store, item.deputyId, "delegation", `You are no longer the deputy for ${toRef(store, item.personId)!.name}`, "/approvals");
  if (item.personId !== session.person.id) notify(store, item.personId, "delegation", `${toRef(store, item.deputyId)!.name} is no longer your deputy`, "/profile#deputy");
  return { status: 204 };
};

// ---- Corrections to a person's own record

const listCorrections = ({ store, session, query }: Context): Result => ({
  body: paginate(store.corrections.filter((item) => item.personId === session.person.id).map(omitPerson).reverse(), query),
});
const addCorrection = ({ store, session, body }: Context): Result => {
  const input = parse(
    z.object({
      field: text("Choose what is wrong."),
      details: text("Write what it should say.").max(500, "Shorten this to 500 characters or fewer."),
    }),
    body,
  );
  const { person } = session;
  const isStaff = person.staffNo !== null;
  const correction = {
    id: `CR-${String(store.corrections.length + 1).padStart(4, "0")}`,
    personId: person.id, ...input, sentAt: new Date().toISOString(),
    sentTo: isStaff ? "Group HR" : "BIG ICT",
  };
  store.corrections.push(correction);
  const roleId = isStaff ? "group_hr" : "super_admin";
  for (const receiver of store.people.filter((candidate) => holdsRole(store, candidate, roleId))) {
    notify(store, receiver.id, "correction_requested", `${person.name} asked for a correction to their record`, isStaff ? `/staff/${person.id}` : "/admin/users");
  }
  return { status: 201, body: { data: omitPerson(correction) } };
};

// ---- Home

const listNotices = ({ store, session, query }: Context): Result => {
  const paths = [orgPath(store, session.person.org_node_id), ...session.grants.flatMap(({ scopePath }) => scopePath ?? [])];
  const notices = store.notices
    .filter((notice) => {
      const target = orgPath(store, notice.org_node_id);
      return paths.some((path) => isWithin(path, target) || isWithin(target, path));
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .map<Notice>(({ org_node_id, ...notice }) => ({ ...notice, audience: findNode(store, org_node_id)!.name }));
  return { body: paginate(notices, query) };
};

export const personalRoutes: MockRoute[] = [
  { method: "GET", path: "/notifications", handle: listNotifications },
  { method: "POST", path: "/notifications/read", handle: readAllNotifications },
  { method: "POST", path: "/notifications/:id/read", handle: readNotification },
  { method: "GET", path: "/me/notification-preferences", handle: getPreferences },
  { method: "PUT", path: "/me/notification-preferences", handle: savePreferences },
  { method: "GET", path: "/admin/notification-events", handle: getNotificationSettings },
  { method: "PUT", path: "/admin/notification-events", handle: saveNotificationSettings },
  { method: "GET", path: "/me/delegations", handle: listMyDelegations },
  { method: "GET", path: "/delegations", handle: listDelegations },
  { method: "POST", path: "/delegations", handle: addDelegation },
  { method: "GET", path: "/delegations/approvers", handle: listApprovers },
  { method: "GET", path: "/delegations/deputies", handle: listDeputies },
  { method: "DELETE", path: "/delegations/:id", handle: endDelegation },
  { method: "GET", path: "/me/corrections", handle: listCorrections },
  { method: "POST", path: "/me/corrections", handle: addCorrection },
  { method: "GET", path: "/notices", handle: listNotices },
];
