import type { AccessChange, AccessReviewRow, AccessReviewTab, AccountDetail, AccountState, AccountSummary, RoleDetail, RoleGrant, RoleGrantCheck, RoleSummary } from "@/lib/api/types";
import { type CalendarDate, addDays, todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { type Session, forbidden, invalid } from "@/lib/mock/http";
import { type HeldRole, assignmentState, rolesOf } from "@/lib/mock/roles";
import type { MockPerson, RoleAssignment } from "@/lib/mock/seed/people";
import type { MockRole } from "@/lib/mock/seed/roles";
import { type MockStore, findNode, findPerson, nearest, toRef } from "@/lib/mock/store";
import type { Permission } from "@/lib/permissions";
import { ACCESS_CONFLICTS, isSensitive } from "@/modules/admin/permission-catalogue";

export const SUPER_ADMIN = "super_admin";
/** Everybody on BIG's staff gets it, so it can never go away. */
const FIXED_ROLES = ["staff", SUPER_ADMIN];
/** Two, because one approves what the other asks for. */
const FEWEST_ADMINS = 2;

export type MockAccount = { state: "active" | "invited"; lastSignInAt: string | null; blocked: { reason: string; byId: string; at: string } | null };
export type GrantRequest = { personId: string; roleId: string; orgNodeId: string | null; from: CalendarDate | null; until: CalendarDate | null; reason: string };
export type RoleValues = { name: string; description: string; permissions: Permission[] };
export type MockAccessChange = {
  id: string;
  what: ({ kind: "grant" } & GrantRequest) | ({ kind: "role"; roleId: string; reason: string } & RoleValues);
  askedById: string;
  askedAt: string;
  state: AccessChange["state"];
  decidedById: string | null;
  decidedAt: string | null;
  comment: string | null;
};
export type MockAccessEvent = { id: string; personId: string | null; roleId: string | null; title: string; byId: string | null; at: string };
export type MockReview = { decision: "keep" | "change"; byId: string; at: string; note: string | null };
export type MockReviewRound = { startedOn: CalendarDate; decisions: Map<string, MockReview> };

const nameOf = (store: MockStore, id: string | null) => toRef(store, id)?.name ?? "BIG-EMS";
export const findRole = (store: MockStore, id: string) => store.roles.find((role) => role.id === id);
export const recordAccess = (store: MockStore, title: string, byId: string | null, { personId = null, roleId = null }: { personId?: string | null; roleId?: string | null }) =>
  store.accessEvents.push({ id: crypto.randomUUID(), personId, roleId, title, byId, at: new Date().toISOString() });

export function accountState(store: MockStore, person: MockPerson): AccountState {
  const account = store.accounts.get(person.id);
  if (person.status === "ended" || !account) return "none";
  return account.blocked ? "blocked" : account.state;
}
export const superAdmins = (store: MockStore) => store.people.filter((person) => accountState(store, person) === "active" && rolesOf(store, person).some(({ role }) => role.id === SUPER_ADMIN));
/** Stops BIG from being left with nobody to approve sensitive access. */
export function lastAdminProblem(store: MockStore, person: MockPerson): string | null {
  const admins = superAdmins(store);
  return admins.length <= FEWEST_ADMINS && admins.some(({ id }) => id === person.id) ? "BIG-EMS needs two Super Admins, because one approves what the other asks for. Give the role to somebody else first." : null;
}

// ---- Roles of a person

export const placeOf = (store: MockStore, orgNodeId: string | null) => (orgNodeId === null ? "Own records only" : (findNode(store, orgNodeId)?.name ?? ""));
/** The roles that count for conflicts: those of today and those that start later. */
const comingRoles = (store: MockStore, person: MockPerson): HeldRole[] =>
  person.roles.flatMap((assignment) => {
    const role = findRole(store, assignment.roleId);
    return role && !role.retired && assignmentState(assignment) !== "ended" ? [{ id: assignment.id, orgNodeId: assignment.orgNodeId, reason: assignment.reason, role }] : [];
  });
type Clash = { id: string; explanation: string; roles: [string, string]; held: [HeldRole, HeldRole] };
export function clashesOf(roles: HeldRole[]): Clash[] {
  return ACCESS_CONFLICTS.flatMap(({ id, first, second, explanation }) => {
    for (const a of roles) {
      if (!a.role.permissions.includes(first)) continue;
      const b = roles.find((other) => other.role.id !== a.role.id && other.role.permissions.includes(second));
      if (b) return [{ id, explanation, roles: [a.role.name, b.role.name] as [string, string], held: [a, b] as [HeldRole, HeldRole] }];
    }
    return [];
  });
}
export const conflictsOf = (store: MockStore, person: MockPerson) =>
  clashesOf(comingRoles(store, person)).map(({ held, ...clash }) => ({ ...clash, reason: held[1].reason ?? held[0].reason }));

export const sensitiveIn = (permissions: readonly Permission[]) => permissions.filter(isSensitive);
export function checkGrant(store: MockStore, person: MockPerson, { roleId, orgNodeId }: Pick<GrantRequest, "roleId" | "orgNodeId">): RoleGrantCheck {
  const role = findRole(store, roleId);
  if (!role) return { conflicts: [], sensitive: [], needsApproval: false };
  const before = comingRoles(store, person);
  const old = clashesOf(before).map(({ id }) => id);
  const conflicts = clashesOf([...before, { id: "new", orgNodeId, reason: null, role }]).filter(({ id }) => !old.includes(id)).map(({ id, explanation, roles }) => ({ id, explanation, roles }));
  const sensitive = sensitiveIn(role.permissions);
  return { conflicts, sensitive, needsApproval: sensitive.length > 0 };
}
/** Admin rights always cover the whole group: half an administrator would see half the rules. */
const isGroupOnly = (role: MockRole) => role.permissions.some((permission) => /^(admin|approval_rules|system)\./.test(permission));

export function checkGrantRequest(store: MockStore, person: MockPerson, input: GrantRequest): RoleGrantCheck {
  const role = findRole(store, input.roleId);
  if (!role || role.retired) throw invalid({ roleId: ["Choose a role from the list."] });
  const node = input.orgNodeId === null ? null : findNode(store, input.orgNodeId);
  if (node === undefined || (node && store.closedNodes.has(node.id))) throw invalid({ orgNodeId: ["Choose a place from the list."] });
  if (isGroupOnly(role) && node?.id !== "big") throw invalid({ orgNodeId: ["This role holds admin rights, so it can only cover Babcock Investment Group."] });
  const today = todayInLagos();
  if (input.from && input.until && input.until < input.from) throw invalid({ until: [`Choose ${formatDate(input.from)} or later.`] });
  if (input.until && input.until < today) throw invalid({ until: [`This date is in the past. Choose ${formatDate(today)} or later.`] });
  if (person.roles.some((held) => held.roleId === role.id && held.orgNodeId === input.orgNodeId && assignmentState(held) !== "ended")) throw invalid({ roleId: [`${person.name} already has this role there.`] });
  if (store.accessChanges.some(({ state, what }) => state === "waiting" && what.kind === "grant" && what.personId === person.id && what.roleId === role.id && what.orgNodeId === input.orgNodeId)) throw invalid({ roleId: ["This is already waiting for approval."] });
  const check = checkGrant(store, person, input);
  if (check.conflicts.length > 0 && !input.reason) throw invalid({ reason: ["Write why this person needs both. It is shown in the access review."] });
  return check;
}
export function giveRole(store: MockStore, input: GrantRequest, byId: string) {
  const person = findPerson(store, input.personId)!;
  const role = findRole(store, input.roleId)!;
  person.roles.push({ id: crypto.randomUUID(), roleId: role.id, orgNodeId: input.orgNodeId, from: input.from, until: input.until, givenById: byId, givenAt: new Date().toISOString(), reason: input.reason || null, ended: null });
  role.wasHeld = true;
  recordAccess(store, `Given the role ${role.name}, ${placeOf(store, input.orgNodeId)}`, byId, { personId: person.id });
}

export function toGrant(store: MockStore, assignment: RoleAssignment): RoleGrant {
  const { id, roleId, orgNodeId, from, until, givenById, givenAt, reason } = assignment;
  return { id, role: { id: roleId, name: findRole(store, roleId)?.name ?? "" }, place: orgNodeId === null ? null : { id: orgNodeId, name: placeOf(store, orgNodeId) }, from, until, state: assignmentState(assignment), givenBy: givenById && nameOf(store, givenById), givenAt, reason };
}

export function toAccount(store: MockStore, person: MockPerson): AccountSummary {
  const roles = rolesOf(store, person);
  return {
    id: person.id, name: person.name, email: person.email, staffNo: person.staffNo, jobTitle: person.jobTitle, place: nearest(store, person.org_node_id, ["unit", "office", "school", "university"])?.name ?? "",
    state: accountState(store, person), roles: [...new Set(roles.map(({ role }) => role.name))], hasSensitive: roles.some(({ role }) => sensitiveIn(role.permissions).length > 0),
    lastSignInAt: store.accounts.get(person.id)?.lastSignInAt ?? null,
  };
}
/** Nobody changes their own access, whatever roles they hold. */
export const ownAccessProblem = (session: Session, personId: string) => (personId === session.person.id ? "You cannot change your own access. Ask another Super Admin." : null);

export function toAccountDetail(store: MockStore, session: Session, person: MockPerson): AccountDetail {
  const access = new Map<string, AccountDetail["access"][number]>();
  for (const { role, orgNodeId } of rolesOf(store, person)) {
    for (const permission of role.permissions) {
      const entry = access.get(permission) ?? { permission, sources: [] };
      entry.sources.push({ role: role.name, place: placeOf(store, orgNodeId) });
      access.set(permission, entry);
    }
  }
  const order = { current: 0, planned: 1, waiting: 2, ended: 3 };
  const waiting = store.accessChanges.flatMap<RoleGrant>(({ id, state, what, askedById, askedAt }) =>
    state === "waiting" && what.kind === "grant" && what.personId === person.id
      ? [{ id, role: { id: what.roleId, name: findRole(store, what.roleId)?.name ?? "" }, place: what.orgNodeId === null ? null : { id: what.orgNodeId, name: placeOf(store, what.orgNodeId) }, from: what.from, until: what.until, state: "waiting", givenBy: nameOf(store, askedById), givenAt: askedAt, reason: what.reason || null }]
      : []);
  const blocked = store.accounts.get(person.id)?.blocked ?? null;
  const review = currentRound(store).decisions.get(person.id);
  return {
    ...toAccount(store, person),
    blocked: blocked && { reason: blocked.reason, by: nameOf(store, blocked.byId), at: blocked.at },
    grants: [...person.roles.map((assignment) => toGrant(store, assignment)), ...waiting].sort((a, b) => order[a.state] - order[b.state]),
    access: [...access.values()],
    conflicts: conflictsOf(store, person),
    history: store.accessEvents.filter((event) => event.personId === person.id).map(({ id, title, byId, at }) => ({ id, title, person: nameOf(store, byId), at })).reverse(),
    lastReview: review ? { decision: review.decision, by: nameOf(store, review.byId), at: review.at } : null,
    changeProblem: person.status === "ended" ? "This person has left BIG, so the account is closed." : ownAccessProblem(session, person.id),
  };
}

// ---- Roles

export const holdersOf = (store: MockStore, roleId: string) =>
  store.people.filter((person) => person.status === "active" && person.roles.some((held) => held.roleId === roleId && assignmentState(held) !== "ended"));
const rulesWith = (store: MockStore, roleId: string) => store.approvalRules.filter((rule) => rule.steps.some((step) => step.role === roleId)).length;
export const toRole = (store: MockStore, { id, name, description, permissions, retired }: MockRole): RoleSummary => ({ id, name, description, permissions, retired, people: holdersOf(store, id).length, hasSensitive: sensitiveIn(permissions).length > 0 });

export function roleProblems(store: MockStore, session: Session, role: MockRole) {
  const holds = holdersOf(store, role.id);
  const rules = rulesWith(store, role.id);
  const isWaiting = store.accessChanges.some(({ state, what }) => state === "waiting" && what.kind === "role" && what.roleId === role.id);
  const change = holds.some(({ id }) => id === session.person.id) ? "You hold this role, so you cannot change it. Ask another Super Admin." : role.id === SUPER_ADMIN ? "The Super Admin role stays as it is, so that BIG-EMS can always be managed." : isWaiting ? "A change to this role is waiting for approval." : role.retired ? "This role is retired. Bring it back to change it." : null;
  const retire = FIXED_ROLES.includes(role.id) ? "BIG-EMS needs this role, so it cannot be retired."
    : rules > 0 ? `${rules} approval ${rules === 1 ? "rule sends" : "rules send"} requests to this role. Change ${rules === 1 ? "that rule" : "those rules"} first.`
      : holds.length > 0 ? `${holds.length} ${holds.length === 1 ? "person holds" : "people hold"} this role. End it for them first.` : null;
  return { change, retire };
}
export function toRoleDetail(store: MockStore, session: Session, role: MockRole): RoleDetail {
  const problems = roleProblems(store, session, role);
  const waiting = store.accessChanges.find(({ state, what }) => state === "waiting" && what.kind === "role" && what.roleId === role.id);
  return {
    ...toRole(store, role),
    holders: holdersOf(store, role.id).map((person) => ({ id: person.id, name: person.name, place: person.roles.filter((held) => held.roleId === role.id && assignmentState(held) !== "ended").map((held) => placeOf(store, held.orgNodeId)).join(", ") })),
    rules: rulesWith(store, role.id), changeProblem: problems.change, retireProblem: problems.retire,
    canDelete: !role.wasHeld && rulesWith(store, role.id) === 0 && session.can("admin.roles.delete"),
    waitingChange: waiting?.id ?? null,
    history: store.accessEvents.filter((event) => event.roleId === role.id).map(({ id, title, byId, at }) => ({ id, title, person: nameOf(store, byId), at })).reverse(),
  };
}

// ---- Changes that need a second Super Admin

export function toAccessChange(store: MockStore, session: Session, change: MockAccessChange): AccessChange {
  const { what } = change;
  const role = findRole(store, what.roleId);
  const isOwn = what.kind === "grant" ? what.personId === session.person.id : holdersOf(store, what.roleId).some(({ id }) => id === session.person.id);
  const mayApprove = session.can("admin.roles.approve");
  const problem = change.state !== "waiting" || !mayApprove ? null
    : change.askedById === session.person.id ? "You asked for this, so another Super Admin has to decide it."
      : isOwn ? "This changes your own access, so another Super Admin has to decide it." : null;
  const details = what.kind === "grant"
    ? [`Role: ${role?.name}`, `Covers: ${placeOf(store, what.orgNodeId)}`, `From: ${what.from ? formatDate(what.from) : "as soon as it is approved"}`, `Until: ${what.until ? formatDate(what.until) : "no end date"}`]
    : [`${holdersOf(store, what.roleId).length} people hold this role`];
  return {
    id: change.id, title: what.kind === "grant" ? `Give ${nameOf(store, what.personId)} the role ${role?.name}` : `Change the role ${role?.name}`, details,
    sensitive: sensitiveIn(what.kind === "grant" ? (role?.permissions ?? []) : what.permissions.filter((permission) => change.state !== "waiting" || !role?.permissions.includes(permission))),
    reason: what.reason || null, askedBy: toRef(store, change.askedById)!, askedAt: change.askedAt, state: change.state, decidedBy: change.decidedById && nameOf(store, change.decidedById), decidedAt: change.decidedAt, comment: change.comment,
    canDecide: change.state === "waiting" && mayApprove && problem === null, canWithdraw: change.state === "waiting" && change.askedById === session.person.id, problem,
  };
}
export function readAccessChange(store: MockStore, session: Session, id: string): MockAccessChange {
  const change = store.accessChanges.find((item) => item.id === id);
  if (!change || !session.can("admin.roles.view")) throw forbidden();
  return change;
}

// ---- The check every three months

const REVIEW_DAYS = 30;
const addMonths = (date: CalendarDate, months: number): CalendarDate => {
  const [year, month, day] = date.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, last));
  return first.toISOString().slice(0, 10) as CalendarDate;
};
/** Starts the next round by itself when the time has come. */
export function currentRound(store: MockStore): MockReviewRound {
  const today = todayInLagos();
  let round = store.reviewRounds.at(-1)!;
  for (let next = addMonths(round.startedOn, store.settings.system.accessReviewMonths.value); next <= today; next = addMonths(next, store.settings.system.accessReviewMonths.value)) {
    round = { startedOn: next, decisions: new Map() };
    store.reviewRounds.push(round);
  }
  return round;
}
export function roundInfo(store: MockStore, total: number, open: number) {
  const { startedOn } = currentRound(store);
  const dueOn = addDays(startedOn, REVIEW_DAYS);
  return { name: `Access review of ${formatDate(startedOn)}`, startedOn, dueOn, total, isOverdue: open > 0 && dueOn < todayInLagos() };
}
export function reviewRows(store: MockStore, session: Session): AccessReviewRow[] {
  const { decisions } = currentRound(store);
  return store.people.filter((person) => accountState(store, person) !== "none").map((person) => {
    const { id, name, jobTitle, place, roles, hasSensitive } = toAccount(store, person);
    const review = decisions.get(id);
    return {
      id, name, jobTitle, place, roles, hasSensitive, conflicts: conflictsOf(store, person).map(({ explanation, reason }) => ({ explanation, reason })),
      decision: review?.decision ?? null, decidedBy: review ? nameOf(store, review.byId) : null, decidedAt: review?.at ?? null, note: review?.note ?? null, isMe: id === session.person.id,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export const REVIEW_TABS: Record<AccessReviewTab, (row: AccessReviewRow) => boolean> = {
  open: (row) => row.decision === null,
  sensitive: (row) => row.decision === null && row.hasSensitive,
  conflicts: (row) => row.decision === null && row.conflicts.length > 0,
  done: (row) => row.decision !== null,
};
