import { z } from "zod";
import type { AccessChangeList, AccessReviewList, AccessReviewTab, AccountCounts, AccountList, AccountState, ApprovalModule, ApprovalRule, AuditModule, OrgNode, OrgNodeDetail, RoleChangeCheck, RuleBook, UnitTemplate } from "@/lib/api/types";
import { isCalendarDate } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/format";
import {
  type GrantRequest, type MockAccessChange, type RoleValues, REVIEW_TABS, SUPER_ADMIN, accountState, checkGrant, checkGrantRequest, currentRound, findRole, giveRole, holdersOf, lastAdminProblem, ownAccessProblem, placeOf,
  readAccessChange, recordAccess, reviewRows, roleProblems, roundInfo, sensitiveIn, superAdmins, toAccessChange, toAccount, toAccountDetail, toRole, toRoleDetail,
} from "@/lib/mock/access";
import { type AuditNote, type Change, auditDay, changesBetween, toAuditEntry } from "@/lib/mock/audit";
import { type Context, type MockRoute, type Result, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { notify } from "@/lib/mock/notify";
import { assignmentState, holdsRole, rolesOf } from "@/lib/mock/roles";
import type { MockPerson } from "@/lib/mock/seed/people";
import { type MockStore, findNode, findPerson, orgPath, toRef } from "@/lib/mock/store";
import { PERMISSIONS, type Permission, isWithin } from "@/lib/permissions";
import { conflictsBetween, isSensitive, permissionInfo, withViews } from "@/modules/admin/permission-catalogue";
import { checkRules, depthIn, ruleProblems, ruleWeight } from "@/modules/admin/rule-checks";
import { REQUISITION_TYPES } from "@/modules/requisitions/rules";

const now = () => new Date().toISOString();
const need = ({ session }: Context, permission: Permission) => {
  if (!session.can(permission)) throw forbidden();
};
const access = (action: string, record: string | null, changes: Change[] = []): AuditNote => ({ module: "access", action, record, changes });
const tellAdmins = (store: MockStore, title: string, href: string, exceptId: string) => superAdmins(store).forEach(({ id }) => id !== exceptId && notify(store, id, "access_change", title, href));
const optionalDate = z.string().refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.").nullable().default(null);
const reasonText = z.string().trim().max(500, "Shorten the reason to 500 characters or fewer.").default("");

// ---- Accounts

function readPerson({ store, params }: Context): MockPerson {
  const person = findPerson(store, params.id);
  if (!person) throw notFound();
  return person;
}
function changeable(context: Context): MockPerson {
  need(context, "admin.users.edit");
  const person = readPerson(context);
  const problem = person.status === "ended" ? "This person has left BIG, so the account is closed." : ownAccessProblem(context.session, person.id);
  if (problem) throw invalid({ form: [problem] });
  return person;
}
const listAccounts = (context: Context): Result => {
  need(context, "admin.users.view");
  const { store, query } = context;
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const roleId = query.get("role");
  const nodeId = query.get("orgNodeId");
  const state = query.get("state") as AccountState | null;
  const place = nodeId ? orgPath(store, nodeId) : null;
  const found = store.people.filter((person) =>
    `${person.name} ${person.staffNo ?? ""} ${person.email ?? ""}`.toLowerCase().includes(search) && (!roleId || holdsRole(store, person, roleId)) && (place === null || isWithin(orgPath(store, person.org_node_id), place)));
  const counts = { all: found.length, active: 0, invited: 0, blocked: 0, none: 0 } satisfies AccountCounts;
  for (const person of found) counts[accountState(store, person)] += 1;
  const rows = found.filter((person) => !state || accountState(store, person) === state).map((person) => toAccount(store, person)).sort((a, b) => a.name.localeCompare(b.name));
  const page = paginate(rows, query);
  return { body: { ...page, meta: { ...page.meta, counts } } satisfies AccountList };
};
const getAccount = (context: Context): Result => {
  need(context, "admin.users.view");
  return { body: { data: toAccountDetail(context.store, context.session, readPerson(context)) } };
};
const blockAccount = (context: Context): Result => {
  const { store, session, body } = context;
  const person = changeable(context);
  const { reason } = parse(z.object({ reason: text("Write why.").max(500, "Shorten the reason to 500 characters or fewer.") }), body);
  const problem = lastAdminProblem(store, person);
  if (problem) throw invalid({ form: [problem] });
  const account = store.accounts.get(person.id);
  if (!account || account.blocked) throw invalid({ form: ["This account is not in use."] });
  account.blocked = { reason, byId: session.person.id, at: now() };
  recordAccess(store, `Blocked: ${reason}`, session.person.id, { personId: person.id });
  return { body: { data: toAccountDetail(store, session, person) }, audit: { module: "account", action: "Account blocked", record: person.name, changes: [{ field: "Reason", before: null, after: reason }] } };
};
const unblockAccount = (context: Context): Result => {
  const { store, session } = context;
  const person = changeable(context);
  const account = store.accounts.get(person.id);
  if (!account?.blocked) throw invalid({ form: ["This account is not blocked."] });
  account.blocked = null;
  recordAccess(store, "Unblocked", session.person.id, { personId: person.id });
  return { body: { data: toAccountDetail(store, session, person) }, audit: { module: "account", action: "Account unblocked", record: person.name, changes: [] } };
};

const grantSchema = z.object({ roleId: text("Choose a role."), orgNodeId: z.string().nullable().default(null), from: optionalDate, until: optionalDate, reason: reasonText });
const checkRole = (context: Context): Result => {
  need(context, "admin.users.edit");
  const input = parse(grantSchema.pick({ roleId: true, orgNodeId: true }), context.body);
  return { body: { data: checkGrant(context.store, readPerson(context), input) } };
};
function nextChange(store: MockStore, what: MockAccessChange["what"], askedById: string): MockAccessChange {
  const change: MockAccessChange = { id: `AC-${String(store.accessChanges.length + 1).padStart(4, "0")}`, what, askedById, askedAt: now(), state: "waiting", decidedById: null, decidedAt: null, comment: null };
  store.accessChanges.push(change);
  return change;
}
function grant(context: Context, request: GrantRequest): { waitingFor: string | null; audit: AuditNote } {
  const { store, session } = context;
  const person = findPerson(store, request.personId)!;
  const role = findRole(store, request.roleId);
  const { needsApproval } = checkGrantRequest(store, person, request);
  const changes = [{ field: "Role", before: null, after: `${role!.name}, ${placeOf(store, request.orgNodeId)}` }, ...(request.reason ? [{ field: "Reason", before: null, after: request.reason }] : [])];
  if (needsApproval) {
    const change = nextChange(store, { kind: "grant", ...request }, session.person.id);
    tellAdmins(store, `${session.person.name} asks to give ${person.name} the role ${role!.name}`, "/admin/access-changes", session.person.id);
    return { waitingFor: change.id, audit: access("Role asked for", person.name, changes) };
  }
  giveRole(store, request, session.person.id);
  notify(store, person.id, "access_change", `You now have the role ${role!.name}`, "/profile");
  return { waitingFor: null, audit: access("Role given", person.name, changes) };
}
const addRoleTo = (context: Context): Result => {
  const { store, session, body } = context;
  const person = changeable(context);
  const { waitingFor, audit } = grant(context, { personId: person.id, ...parse(grantSchema, body) });
  return { status: 201, body: { data: toAccountDetail(store, session, person), meta: { waitingFor } }, audit };
};
const endRole = (context: Context): Result => {
  const { store, session, params } = context;
  const person = changeable(context);
  const held = person.roles.find(({ id }) => id === params.grantId);
  if (!held || assignmentState(held) === "ended") throw notFound();
  const role = findRole(store, held.roleId)!;
  if (role.id === SUPER_ADMIN) {
    const problem = lastAdminProblem(store, person);
    if (problem) throw invalid({ form: [problem] });
  }
  if (role.id === "staff" && person.staffNo !== null) throw invalid({ form: ["Everybody on BIG's staff has this role. To stop somebody from signing in, block the account."] });
  held.ended = { byId: session.person.id, at: now() };
  recordAccess(store, `Role ended: ${role.name}, ${placeOf(store, held.orgNodeId)}`, session.person.id, { personId: person.id });
  return { body: { data: toAccountDetail(store, session, person) }, audit: access("Role ended", person.name, [{ field: "Role", before: `${role.name}, ${placeOf(store, held.orgNodeId)}`, after: null }]) };
};

const inviteSchema = z.object({
  name: text("Enter the full name.").max(120, "Shorten the name to 120 characters or fewer."), email: text("Enter an email address.").pipe(z.email("Enter a full email address, for example name@example.com.")), jobTitle: text("Enter the job title."),
  orgNodeId: text("Choose where this person works."), roleId: text("Choose a role."), until: optionalDate, reason: reasonText,
});
const invite = (context: Context): Result => {
  need(context, "admin.users.create");
  const { store, session, body } = context;
  const input = parse(inviteSchema, body);
  if (store.people.some((person) => person.email?.toLowerCase() === input.email.toLowerCase())) throw invalid({ email: ["Somebody already uses this email address."] });
  if (!findNode(store, input.orgNodeId)) throw invalid({ orgNodeId: ["Choose where this person works."] });
  const person: MockPerson = { id: crypto.randomUUID(), staffNo: null, name: input.name, email: input.email, jobTitle: input.jobTitle, org_node_id: input.orgNodeId, employmentType: null, status: "active", grade: null, roles: [] };
  const role = findRole(store, input.roleId);
  const isForGroup = role?.permissions.some((permission) => isSensitive(permission) && !permission.startsWith("staff.") && !permission.startsWith("file."));
  store.people.push(person);
  try {
    store.accounts.set(person.id, { state: "invited", lastSignInAt: null, blocked: null });
    const { waitingFor, audit } = grant(context, { personId: person.id, roleId: input.roleId, orgNodeId: isForGroup ? "big" : input.orgNodeId, from: null, until: input.until, reason: input.reason });
    recordAccess(store, "Invited", session.person.id, { personId: person.id });
    return { status: 201, body: { data: toAccountDetail(store, session, person), meta: { waitingFor } }, audit: { module: "account", action: "Person invited", record: person.name, changes: audit.changes } };
  } catch (error) {
    // Nothing is kept when the role is refused.
    store.people.pop();
    store.accounts.delete(person.id);
    throw error;
  }
};
const inviteAgain = (context: Context): Result => {
  const { store, session } = context;
  const person = changeable(context);
  if (accountState(store, person) !== "invited") throw invalid({ form: ["This person has already signed in."] });
  recordAccess(store, "Invitation sent again", session.person.id, { personId: person.id });
  return { body: { data: toAccountDetail(store, session, person) }, audit: { module: "account", action: "Invitation sent again", record: person.name, changes: [] } };
};

// ---- Roles

function readRole({ store, params }: Context) {
  const role = findRole(store, params.id);
  if (!role) throw notFound();
  return role;
}
const listRoles = (context: Context): Result => {
  need(context, "admin.roles.view");
  const { store, query } = context;
  const rows = store.roles.map((role) => toRole(store, role)).sort((a, b) => Number(a.retired) - Number(b.retired) || a.name.localeCompare(b.name));
  return { body: paginate(rows, query) };
};
const getRole = (context: Context): Result => {
  need(context, "admin.roles.view");
  return { body: { data: toRoleDetail(context.store, context.session, readRole(context)) } };
};
const roleSchema = z.object({
  name: text("Enter a name for the role.").max(80, "Shorten the name to 80 characters or fewer."),
  description: text("Say in one sentence who this role is for.").max(200, "Shorten this to 200 characters or fewer."),
  permissions: z.array(z.enum(PERMISSIONS)).min(1, "Tick at least one permission."),
  reason: reasonText,
});
function readRoleValues({ store, body }: Context, exceptId?: string) {
  const { reason, ...input } = parse(roleSchema, body);
  if (store.roles.some((role) => role.id !== exceptId && role.name.toLowerCase() === input.name.toLowerCase())) throw invalid({ name: ["Another role has this name. Choose another one."] });
  return { reason, values: { ...input, permissions: withViews(input.permissions) } satisfies RoleValues };
}
const names = (permissions: readonly Permission[]) => permissions.map((id) => permissionInfo(id).name).join(", ") || null;
const addRole = (context: Context): Result => {
  need(context, "admin.roles.create");
  const { store, session } = context;
  const { values } = readRoleValues(context);
  const slug = values.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "role";
  const role = { ...values, id: findRole(store, slug) ? `${slug}_${store.roles.length}` : slug, retired: false, wasHeld: false };
  store.roles.push(role);
  recordAccess(store, "Role added", session.person.id, { roleId: role.id });
  return { status: 201, body: { data: toRoleDetail(store, session, role), meta: { waitingFor: null } }, audit: access("Role added", role.name, [{ field: "Permissions", before: null, after: names(role.permissions) }]) };
};
function compareRole(store: MockStore, roleId: string, values: Pick<RoleValues, "permissions">): RoleChangeCheck {
  const role = findRole(store, roleId)!;
  const permissions = withViews(values.permissions);
  const added = permissions.filter((id) => !role.permissions.includes(id));
  const holders = holdersOf(store, roleId);
  const conflicts = holders.flatMap((person) => {
    const roles = person.roles.flatMap((held) => (assignmentState(held) === "ended" ? [] : (findRole(store, held.roleId) ?? [])));
    const old = conflictsBetween(roles).map(({ id }) => id);
    return conflictsBetween(roles.map((held) => (held.id === roleId ? { id: held.id, permissions } : held))).filter(({ id }) => !old.includes(id)).map(({ explanation }) => ({ person: person.name, explanation }));
  });
  const sensitive = sensitiveIn(added);
  return { added, removed: role.permissions.filter((id) => !permissions.includes(id)), people: holders.length, sensitive, needsApproval: sensitive.length > 0 && holders.length > 0, conflicts };
}
const checkRoleChange = (context: Context): Result => {
  need(context, "admin.roles.edit");
  const role = readRole(context);
  return { body: { data: compareRole(context.store, role.id, parse(roleSchema.pick({ permissions: true }), context.body)) } };
};
function applyRole(store: MockStore, roleId: string, values: RoleValues, byId: string): Change[] {
  const role = findRole(store, roleId)!;
  const { added, removed } = compareRole(store, roleId, values) as { added: Permission[]; removed: Permission[] };
  const changes = changesBetween({ Name: [role.name, values.name], Description: [role.description, values.description], "Added": [null, names(added)], "Taken away": [names(removed), null] });
  Object.assign(role, { name: values.name, description: values.description, permissions: withViews(values.permissions) });
  if (added.length > 0) recordAccess(store, `Added: ${names(added)}`, byId, { roleId });
  if (removed.length > 0) recordAccess(store, `Taken away: ${names(removed)}`, byId, { roleId });
  return changes;
}
const changeRole = (context: Context): Result => {
  need(context, "admin.roles.edit");
  const { store, session } = context;
  const role = readRole(context);
  const { change } = roleProblems(store, session, role);
  if (change) throw invalid({ form: [change] });
  const { reason, values } = readRoleValues(context, role.id);
  const check = compareRole(store, role.id, values);
  const steps = store.approvalRules.filter((rule) => rule.steps.some((step) => step.role === role.id) && !values.permissions.includes(`${rule.module}.approve` as Permission));
  if (steps.length > 0) throw invalid({ permissions: ["Approval rules send requests to this role, so it has to keep the Approve permission for them. Change the rules first."] });
  if (check.conflicts.length > 0 && !reason) throw invalid({ reason: ["Write why these people need both. It is shown in the access review."] });
  if (check.needsApproval) {
    const { id } = nextChange(store, { kind: "role", roleId: role.id, reason, ...values }, session.person.id);
    tellAdmins(store, `${session.person.name} asks to change the role ${role.name}`, "/admin/access-changes", session.person.id);
    return { body: { data: toRoleDetail(store, session, role), meta: { waitingFor: id } }, audit: access("Role change asked for", role.name, [{ field: "Added", before: null, after: names(check.added as Permission[]) }]) };
  }
  if (check.conflicts.length > 0) for (const person of holdersOf(store, role.id)) for (const held of person.roles) if (held.roleId === role.id) held.reason ??= reason;
  const changes = applyRole(store, role.id, values, session.person.id);
  return { body: { data: toRoleDetail(store, session, role), meta: { waitingFor: null } }, audit: access("Role changed", role.name, changes) };
};
const setRetired = (retired: boolean) => (context: Context): Result => {
  need(context, "admin.roles.edit");
  const { store, session } = context;
  const role = readRole(context);
  const problem = retired ? roleProblems(store, session, role).retire : null;
  if (problem) throw invalid({ form: [problem] });
  role.retired = retired;
  recordAccess(store, retired ? "Role retired" : "Role brought back", session.person.id, { roleId: role.id });
  return { body: { data: toRoleDetail(store, session, role) }, audit: access(retired ? "Role retired" : "Role brought back", role.name) };
};
const deleteRole = (context: Context): Result => {
  need(context, "admin.roles.delete");
  const { store, session } = context;
  const role = readRole(context);
  if (!toRoleDetail(store, session, role).canDelete) throw invalid({ form: ["Somebody has held this role, so its history has to stay. Retire it instead."] });
  store.roles = store.roles.filter((other) => other !== role);
  return { status: 204, audit: access("Role deleted", role.name) };
};

// ---- Second approval

const listChanges = (context: Context): Result => {
  need(context, "admin.roles.view");
  const { store, session, query } = context;
  const isWaiting = query.get("tab") !== "decided";
  const waiting = store.accessChanges.filter(({ state }) => state === "waiting");
  const decided = store.accessChanges.filter(({ state }) => state !== "waiting");
  const page = paginate([...(isWaiting ? waiting : decided)].sort((a, b) => b.askedAt.localeCompare(a.askedAt)).map((change) => toAccessChange(store, session, change)), query);
  return { body: { ...page, meta: { ...page.meta, counts: { waiting: waiting.length, decided: decided.length }, hasSecondAdmin: superAdmins(store).length > 1 } } satisfies AccessChangeList };
};
const decideChange = (context: Context): Result => {
  need(context, "admin.roles.approve");
  const { store, session, body, params } = context;
  const change = readAccessChange(store, session, params.id);
  const shown = toAccessChange(store, session, change);
  if (change.state !== "waiting") throw invalid({ form: ["This has already been decided."] });
  if (!shown.canDecide) throw invalid({ form: [shown.problem ?? "You cannot decide this."] });
  const { action, comment } = parse(z.object({ action: z.enum(["approve", "decline"], { error: "Choose what to do." }), comment: reasonText }), body);
  if (action === "decline" && !comment) throw invalid({ comment: ["Write why you are declining it."] });
  if (action === "approve") {
    if (change.what.kind === "grant") {
      const { personId, roleId, orgNodeId, from, until, reason } = change.what;
      const request: GrantRequest = { personId, roleId, orgNodeId, from, until, reason };
      const role = findRole(store, request.roleId);
      if (!role || role.retired || findPerson(store, request.personId)?.status !== "active") throw invalid({ form: ["This can no longer be done, because the person or the role is no longer in use. Decline it."] });
      giveRole(store, request, change.askedById);
      notify(store, request.personId, "access_change", `You now have the role ${role.name}`, "/profile");
    } else applyRole(store, change.what.roleId, change.what, change.askedById);
  }
  Object.assign(change, { state: action === "approve" ? "approved" : "declined", decidedById: session.person.id, decidedAt: now(), comment: comment || null });
  notify(store, change.askedById, "access_change", `${session.person.name} ${action === "approve" ? "approved" : "declined"}: ${shown.title}`, "/admin/access-changes?tab=decided");
  return { body: { data: toAccessChange(store, session, change) }, audit: access(action === "approve" ? "Sensitive access approved" : "Sensitive access declined", `${change.id} ${shown.title}`, comment ? [{ field: "Comment", before: null, after: comment }] : []) };
};
const withdrawChange = (context: Context): Result => {
  const { store, session, params } = context;
  const change = readAccessChange(store, session, params.id);
  if (change.state !== "waiting" || change.askedById !== session.person.id) throw forbidden();
  Object.assign(change, { state: "withdrawn", decidedById: session.person.id, decidedAt: now() });
  return { body: { data: toAccessChange(store, session, change) }, audit: access("Request for access withdrawn", change.id) };
};

// ---- Access reviews

const listReviews = (context: Context): Result => {
  need(context, "admin.reviews.view");
  const { store, session, query } = context;
  const tab = (query.get("tab") ?? "open") as AccessReviewTab;
  if (!Object.hasOwn(REVIEW_TABS, tab)) throw notFound();
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const all = reviewRows(store, session);
  const counts = Object.fromEntries(Object.entries(REVIEW_TABS).map(([name, test]) => [name, all.filter(test).length])) as Record<AccessReviewTab, number>;
  const page = paginate(all.filter((row) => REVIEW_TABS[tab](row) && row.name.toLowerCase().includes(search)), query);
  return { body: { ...page, meta: { ...page.meta, counts, round: roundInfo(store, all.length, counts.open) } } satisfies AccessReviewList };
};
const reviewPerson = (context: Context): Result => {
  need(context, "admin.reviews.edit");
  const { store, session, body, params } = context;
  const row = reviewRows(store, session).find(({ id }) => id === params.id);
  if (!row) throw notFound();
  if (row.isMe) throw invalid({ form: ["You cannot check your own access. Ask another Super Admin."] });
  const { decision, note } = parse(z.object({ decision: z.enum(["keep", "change"], { error: "Choose what to do." }), note: reasonText }), body);
  if (decision === "change" && !note) throw invalid({ note: ["Write what has to change."] });
  currentRound(store).decisions.set(row.id, { decision, byId: session.person.id, at: now(), note: note || null });
  recordAccess(store, decision === "keep" ? "Access checked: still needed" : `Access checked: has to change. ${note}`, session.person.id, { personId: row.id });
  return { body: { data: reviewRows(store, session).find(({ id }) => id === row.id) }, audit: access(decision === "keep" ? "Access confirmed" : "Access to be changed", row.name, note ? [{ field: "Note", before: null, after: note }] : []) };
};
const keepMany = (context: Context): Result => {
  need(context, "admin.reviews.edit");
  const { store, session, body } = context;
  const { ids } = parse(z.object({ ids: z.array(z.string()).min(1, "Choose at least one person.").max(100) }), body);
  const rows = reviewRows(store, session).filter((row) => ids.includes(row.id));
  if (rows.some((row) => row.isMe || row.hasSensitive || row.conflicts.length > 0 || row.decision !== null)) throw invalid({ form: ["People with sensitive access or conflicts have to be checked one by one."] });
  for (const row of rows) {
    currentRound(store).decisions.set(row.id, { decision: "keep", byId: session.person.id, at: now(), note: null });
    recordAccess(store, "Access checked: still needed", session.person.id, { personId: row.id });
  }
  return { body: { data: { done: rows.length } }, audit: access("Access confirmed", `${rows.length} people`, [{ field: "People", before: null, after: rows.map(({ name }) => name).join(", ") }]) };
};

// ---- Organisation

const OPEN_STATES = ["awaiting_approval", "awaiting_room_check", "awaiting_signatures", "returned"];
function closeProblem(store: MockStore, node: OrgNode): string | null {
  if (node.parentId === null || ["group-office", "central-store", "guest-house"].includes(node.id)) return "BIG-EMS needs this one, so it cannot be closed.";
  const people = store.people.filter((person) => person.status === "active" && isWithin(orgPath(store, person.org_node_id), node.path)).length;
  if (people > 0) return `${people} ${people === 1 ? "person still works" : "people still work"} here. Move them first.`;
  if (store.orgNodes.some((other) => other.parentId === node.id && !store.closedNodes.has(other.id))) return "It still has open departments. Close them first.";
  const open = store.requests.filter((request) => OPEN_STATES.includes(request.status) && isWithin(orgPath(store, request.org_node_id), node.path)).length;
  return open > 0 ? `${open} ${open === 1 ? "request is" : "requests are"} still open here. Finish ${open === 1 ? "it" : "them"} first.` : null;
}
const toNode = (store: MockStore, node: OrgNode): OrgNodeDetail => {
  const manager = store.people.find((person) => person.status === "active" && rolesOf(store, person).some(({ role, orgNodeId }) => orgNodeId === node.id && ["unit_manager", "supervisor", "dean", "head_of_department"].includes(role.id)));
  return {
    ...node, people: store.people.filter((person) => person.status === "active" && isWithin(orgPath(store, person.org_node_id), node.path)).length, manager: manager ? toRef(store, manager.id) : null,
    isClosed: store.closedNodes.has(node.id), closeProblem: closeProblem(store, node),
  };
};
const listOrganisation = (context: Context): Result => {
  need(context, "admin.organisation.view");
  return { body: { data: context.store.orgNodes.map((node) => toNode(context.store, node)) } };
};
const TEMPLATES: Record<UnitTemplate["id"], { departments: string[]; shiftBased: boolean }> = {
  Retail: { departments: ["Sales floor", "Checkout", "Stockroom"], shiftBased: false },
  "Food service": { departments: ["Kitchen", "Dining service"], shiftBased: true },
  Hospitality: { departments: ["Front desk", "Housekeeping", "Kitchen and bar"], shiftBased: true },
  Manufacturing: { departments: ["Production", "Quality control", "Dispatch"], shiftBased: false },
};
const listTemplates = (context: Context): Result => {
  need(context, "admin.organisation.create");
  const { templates } = context.store.appraisalLibrary;
  return { body: { data: Object.entries(TEMPLATES).map(([id, template]) => ({ id: id as UnitTemplate["id"], ...template, kpis: new Set(templates.filter((template) => template.unitTemplate === id).flatMap((template) => template.kpis.map(({ kpiId }) => kpiId))).size })) } };
};
const nodeName = text("Enter a name.").max(60, "Shorten the name to 60 characters or fewer.");
function addNode(store: MockStore, parent: OrgNode, name: string, more: Partial<OrgNode> & Pick<OrgNode, "kind">): OrgNode {
  const slug = `${more.kind === "department" ? `${parent.id}-` : ""}${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "place"}`;
  const id = findNode(store, slug) ? `${slug}-${store.orgNodes.length}` : slug;
  const node: OrgNode = { id, parentId: parent.id, path: `${parent.path}.${id}`, name, template: null, shiftBased: parent.shiftBased, ...more };
  // Straight after its last relative, so that lists stay in the order of the tree.
  const last = store.orgNodes.findLastIndex((other) => isWithin(other.path, parent.path));
  store.orgNodes.splice(last + 1, 0, node);
  return node;
}
function requireFreeName(store: MockStore, parentId: string | null, name: string, field = "name", exceptId?: string) {
  if (store.orgNodes.some((node) => node.parentId === parentId && node.id !== exceptId && node.name.toLowerCase() === name.toLowerCase())) throw invalid({ [field]: [`${name} already exists there. Choose another name.`] });
}
const unitSchema = z.object({
  template: z.enum(["Retail", "Food service", "Hospitality", "Manufacturing"], { error: "Choose the kind of unit." }), name: nodeName, shiftBased: z.boolean(),
  workingWeek: z.array(z.int().min(1).max(7)).min(1, "Choose at least one working day."), departments: z.array(nodeName).min(1, "Add at least one department.").max(20, "Add 20 departments or fewer."), managerId: z.string().nullable().default(null),
});
const addUnit = (context: Context): Result => {
  need(context, "admin.organisation.create");
  const { store, session, body } = context;
  const input = parse(unitSchema, body);
  requireFreeName(store, "big", input.name);
  if (new Set(input.departments.map((name) => name.toLowerCase())).size !== input.departments.length) throw invalid({ departments: ["Two departments have the same name. Change one of them."] });
  const manager = input.managerId ? findPerson(store, input.managerId) : null;
  if (manager === undefined || (manager && (manager.staffNo === null || manager.status !== "active"))) throw invalid({ managerId: ["Choose a person from the list."] });
  if (manager) {
    if (!session.can("admin.users.edit")) throw forbidden();
    const problem = ownAccessProblem(session, manager.id) ?? (checkGrant(store, manager, { roleId: "unit_manager", orgNodeId: null }).conflicts.length > 0 ? "This person has a role that conflicts with being a Unit Manager. Leave this empty and give the role on their account page." : null);
    if (problem) throw invalid({ managerId: [problem] });
  }
  const unit = addNode(store, findNode(store, "big")!, input.name, { kind: "unit", template: input.template, shiftBased: input.shiftBased });
  for (const name of input.departments) addNode(store, unit, name, { kind: "department" });
  store.settings.calendar.workingWeek.value[unit.id] = [...input.workingWeek].sort();
  if (manager) {
    giveRole(store, { personId: manager.id, roleId: "unit_manager", orgNodeId: unit.id, from: null, until: null, reason: "" }, session.person.id);
    notify(store, manager.id, "access_change", `You are now the Unit Manager of ${unit.name}`, "/profile");
  }
  return { status: 201, body: { data: toNode(store, unit) }, audit: { module: "organisation", action: "Unit added", record: unit.name, changes: changesBetween({ Kind: [null, input.template], Departments: [null, input.departments.join(", ")], "Unit Manager": [null, manager?.name ?? null] }) } };
};
const addDepartment = (context: Context): Result => {
  need(context, "admin.organisation.create");
  const { store, body } = context;
  const input = parse(z.object({ parentId: text("Choose where it belongs."), name: nodeName }), body);
  const parent = findNode(store, input.parentId);
  if (!parent || !["unit", "school", "university"].includes(parent.kind) || store.closedNodes.has(parent.id)) throw invalid({ parentId: ["Choose where it belongs."] });
  requireFreeName(store, parent.id, input.name);
  const node = addNode(store, parent, input.name, { kind: "department" });
  return { status: 201, body: { data: toNode(store, node) }, audit: { module: "organisation", action: "Department added", record: `${node.name}, ${parent.name}`, changes: [] } };
};
function changeableNode(context: Context): OrgNode {
  need(context, "admin.organisation.edit");
  const node = findNode(context.store, context.params.id);
  if (!node) throw notFound();
  return node;
}
const renameNode = (context: Context): Result => {
  const { store, body } = context;
  const node = changeableNode(context);
  const { name } = parse(z.object({ name: nodeName }), body);
  requireFreeName(store, node.parentId, name, "name", node.id);
  const changes = changesBetween({ Name: [node.name, name] });
  node.name = name;
  return { body: { data: toNode(store, node) }, audit: { module: "organisation", action: "Renamed", record: name, changes } };
};
const setClosed = (isClosed: boolean) => (context: Context): Result => {
  const { store } = context;
  const node = changeableNode(context);
  const problem = isClosed ? closeProblem(store, node) : node.parentId && store.closedNodes.has(node.parentId) ? "Open the unit it belongs to first." : null;
  if (problem) throw invalid({ form: [problem] });
  if (isClosed) store.closedNodes.add(node.id);
  else store.closedNodes.delete(node.id);
  return { body: { data: toNode(store, node) }, audit: { module: "organisation", action: isClosed ? "Closed" : "Opened again", record: node.name, changes: [] } };
};

// ---- Approval rules

function ruleBook(store: MockStore): RuleBook {
  const hasPeople = (roleId: string) => store.people.some((person) => person.status === "active" && holdsRole(store, person, roleId));
  const roles = Object.fromEntries((["leave", "requisition", "voucher"] as const).map((module) => [module, store.roles.filter((role) => !role.retired && role.permissions.includes(`${module}.approve`)).map(({ id, name }) => ({ id, name, hasPeople: hasPeople(id) }))])) as RuleBook["roles"];
  return {
    rules: store.approvalRules, warnings: checkRules(store.approvalRules, Object.values(roles).flat()), roles,
    requestTypes: { leave: store.settings.leave.types.value.map(({ id, name }) => ({ id, name })), requisition: Object.entries(REQUISITION_TYPES).map(([id, { name }]) => ({ id, name })), voucher: [] },
    itemCategories: ruleCategories(store),
  };
}
const ruleCategories = (store: MockStore) => [...new Set(store.catalogue.flatMap(({ category }) => category ?? []))].map((id) => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1).replaceAll("_", " ") }));
const getRuleBook = (context: Context): Result => {
  need(context, "approval_rules.view");
  return { body: { data: ruleBook(context.store) } };
};
const amount = z.int({ error: "Enter the amount in whole kobo." }).nonnegative().nullable().default(null);
const ruleSchema = z.object({
  module: z.enum(["leave", "requisition", "voucher"], { error: "Choose a type of request." }), org_node_id: z.string().nullable().default(null), requestType: z.string().nullable().default(null), itemCategory: z.string().nullable().default(null),
  minAmount: amount, maxAmount: amount, maxDays: z.int("Enter a whole number of days.").positive("Enter 1 or more.").nullable().default(null),
  steps: z.array(z.object({ role: text("Choose a role."), deadlineHours: z.int("Enter a whole number of hours.").min(1, "Enter 1 or more.").max(720, "Enter 720 or less.") })).max(8, "Use 8 steps or fewer."),
});
function readRule({ store, body }: Context, id?: string): Omit<ApprovalRule, "id"> {
  const input = parse(ruleSchema, body);
  const book = ruleBook(store);
  if (input.org_node_id && (!findNode(store, input.org_node_id) || store.closedNodes.has(input.org_node_id))) throw invalid({ org_node_id: ["Choose a place from the list."] });
  if (input.requestType && !book.requestTypes[input.module].some((type) => type.id === input.requestType)) throw invalid({ requestType: ["Choose a type from the list."] });
  if (input.itemCategory && (input.module !== "requisition" || !book.itemCategories.some((category) => category.id === input.itemCategory))) throw invalid({ itemCategory: ["Choose a category from the list."] });
  const old = store.approvalRules.find((rule) => rule.id === id);
  const steps = input.steps.map(({ role, deadlineHours }) => {
    const known = book.roles[input.module].find((item) => item.id === role);
    if (!known) throw invalid({ steps: ["Choose roles that may approve this type of request."] });
    return { role, deadlineHours, label: old?.steps.find((step) => step.role === role)?.label ?? known.name };
  });
  const rule = {
    ...input, steps, minAmount: input.module === "requisition" ? (input.minAmount ?? 0) : null, maxAmount: input.module === "requisition" ? input.maxAmount : null, maxDays: input.module === "leave" ? input.maxDays : null, sample: false, priority: 0,
  };
  const problems = ruleProblems({ ...rule, id }, store.approvalRules);
  if (Object.keys(problems).length > 0) throw invalid(Object.fromEntries(Object.entries(problems).map(([field, message]) => [field, [message]])));
  return { ...rule, priority: ruleWeight(rule, depthIn(store.orgNodes)) };
}
function describeRule(store: MockStore, rule: Omit<ApprovalRule, "id">): Record<string, string | null> {
  return {
    Place: rule.org_node_id ? placeOf(store, rule.org_node_id) : "Every unit", Type: rule.requestType, Category: rule.itemCategory, "Amount from": rule.minAmount === null ? null : formatMoney(rule.minAmount), "Amount to": rule.maxAmount === null ? null : formatMoney(rule.maxAmount),
    "Days up to": rule.maxDays === null ? null : formatNumber(rule.maxDays), Approvers: rule.steps.map((step) => `${step.label} (${step.deadlineHours} hours)`).join(", "),
  };
}
const ruleChanges = (store: MockStore, before: Omit<ApprovalRule, "id"> | null, after: Omit<ApprovalRule, "id"> | null) => {
  const [old, next] = [before && describeRule(store, before), after && describeRule(store, after)];
  return changesBetween(Object.fromEntries(Object.keys(old ?? next ?? {}).map((field) => [field, [old?.[field] ?? null, next?.[field] ?? null]])));
};
const RULE_RECORDS: Record<ApprovalModule, string> = { leave: "Leave rule", requisition: "Requisition rule", voucher: "Guest voucher rule" };
const addRule = (context: Context): Result => {
  need(context, "approval_rules.create");
  const { store } = context;
  const rule = { ...readRule(context), id: `rule-${crypto.randomUUID().slice(0, 8)}` };
  store.approvalRules.push(rule);
  return { status: 201, body: { data: ruleBook(store) }, audit: { module: "approval_rule", action: "Approval rule added", record: RULE_RECORDS[rule.module], changes: ruleChanges(store, null, rule) } };
};
const changeRule = (context: Context): Result => {
  need(context, "approval_rules.edit");
  const { store, params } = context;
  const index = store.approvalRules.findIndex(({ id }) => id === params.id);
  if (index < 0) throw notFound();
  const before = store.approvalRules[index];
  const rule = { ...readRule(context, params.id), id: params.id };
  store.approvalRules[index] = rule;
  return { body: { data: ruleBook(store) }, audit: { module: "approval_rule", action: "Approval rule changed", record: RULE_RECORDS[rule.module], changes: ruleChanges(store, before, rule) } };
};
const removeRule = (context: Context): Result => {
  need(context, "approval_rules.delete");
  const { store, params } = context;
  const rule = store.approvalRules.find(({ id }) => id === params.id);
  if (!rule) throw notFound();
  store.approvalRules = store.approvalRules.filter((other) => other !== rule);
  return { body: { data: ruleBook(store) }, audit: { module: "approval_rule", action: "Approval rule switched off", record: RULE_RECORDS[rule.module], changes: ruleChanges(store, rule, null) } };
};

// ---- Settings and audit log

const whole = (min: number, max: number) => z.int("Enter a whole number.").min(min, `Enter ${formatNumber(min)} or more.`).max(max, `Enter ${formatNumber(max)} or less.`);
const settingsSchema = z.object({ idleSignOutMinutes: whole(5, 480), recycleBinDays: whole(1, 365), storagePerPersonMb: whole(10, 1_000_000), storagePerUnitMb: whole(10, 10_000_000), outsideSharing: z.boolean() });
const SETTING_NAMES = { idleSignOutMinutes: "Sign out after (minutes)", recycleBinDays: "Days in the recycle bin", storagePerPersonMb: "Room per person (MB)", storagePerUnitMb: "Room per unit (MB)", outsideSharing: "Links for people outside BIG" } as const;
const changeSettings = (context: Context): Result => {
  need(context, "system.settings.edit");
  const { store, body } = context;
  const input = parse(settingsSchema, body);
  const { system } = store.settings;
  const show = (value: number | boolean) => (typeof value === "boolean" ? (value ? "Allowed" : "Not allowed") : formatNumber(value));
  const changes = changesBetween(Object.fromEntries(Object.entries(SETTING_NAMES).map(([key, name]) => [name, [show(system[key as keyof typeof SETTING_NAMES].value), show(input[key as keyof typeof SETTING_NAMES])]])));
  store.settings.system = { ...system, ...Object.fromEntries(Object.entries(input).map(([key, value]) => [key, { value, sample: false }])) } as typeof system;
  return { body: { data: store.settings.system }, audit: { module: "settings", action: "System settings changed", record: null, changes } };
};

const listAudit = (context: Context): Result => {
  need(context, "audit.view");
  const { store, query } = context;
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const area = query.get("module") as AuditModule | null;
  const [personId, from, to] = [query.get("personId"), query.get("from"), query.get("to")];
  const found = store.audit
    .filter((entry) => (!area || entry.module === area) && (!personId || entry.personId === personId) && (!from || auditDay(entry) >= from) && (!to || auditDay(entry) <= to) && `${entry.action} ${entry.record ?? ""}`.toLowerCase().includes(search))
    .toReversed();
  const page = paginate(found, query);
  return { body: { ...page, data: page.data.map((entry) => toAuditEntry(store, entry)) } };
};

export const adminRoutes: MockRoute[] = [
  { method: "GET", path: "/admin/accounts", handle: listAccounts },
  { method: "POST", path: "/admin/accounts", handle: invite },
  { method: "GET", path: "/admin/accounts/:id", handle: getAccount },
  { method: "POST", path: "/admin/accounts/:id/block", handle: blockAccount },
  { method: "POST", path: "/admin/accounts/:id/unblock", handle: unblockAccount },
  { method: "POST", path: "/admin/accounts/:id/invitation", handle: inviteAgain },
  { method: "POST", path: "/admin/accounts/:id/roles", handle: addRoleTo },
  { method: "POST", path: "/admin/accounts/:id/roles/check", handle: checkRole },
  { method: "POST", path: "/admin/accounts/:id/roles/:grantId/end", handle: endRole },
  { method: "GET", path: "/admin/roles", handle: listRoles },
  { method: "POST", path: "/admin/roles", handle: addRole },
  { method: "GET", path: "/admin/roles/:id", handle: getRole },
  { method: "PUT", path: "/admin/roles/:id", handle: changeRole },
  { method: "DELETE", path: "/admin/roles/:id", handle: deleteRole },
  { method: "POST", path: "/admin/roles/:id/check", handle: checkRoleChange },
  { method: "POST", path: "/admin/roles/:id/retire", handle: setRetired(true) },
  { method: "POST", path: "/admin/roles/:id/bring-back", handle: setRetired(false) },
  { method: "GET", path: "/admin/access-changes", handle: listChanges },
  { method: "POST", path: "/admin/access-changes/:id/decision", handle: decideChange },
  { method: "POST", path: "/admin/access-changes/:id/withdraw", handle: withdrawChange },
  { method: "GET", path: "/admin/access-reviews", handle: listReviews },
  { method: "POST", path: "/admin/access-reviews/keep", handle: keepMany },
  { method: "POST", path: "/admin/access-reviews/:id", handle: reviewPerson },
  { method: "GET", path: "/admin/organisation", handle: listOrganisation },
  { method: "GET", path: "/admin/unit-templates", handle: listTemplates },
  { method: "POST", path: "/admin/organisation/units", handle: addUnit },
  { method: "POST", path: "/admin/organisation/departments", handle: addDepartment },
  { method: "PATCH", path: "/admin/organisation/:id", handle: renameNode },
  { method: "POST", path: "/admin/organisation/:id/close", handle: setClosed(true) },
  { method: "POST", path: "/admin/organisation/:id/open", handle: setClosed(false) },
  { method: "GET", path: "/admin/rule-book", handle: getRuleBook },
  { method: "POST", path: "/approval-rules", handle: addRule },
  { method: "PUT", path: "/approval-rules/:id", handle: changeRule },
  { method: "DELETE", path: "/approval-rules/:id", handle: removeRule },
  { method: "PATCH", path: "/settings/system", handle: changeSettings },
  { method: "GET", path: "/audit-log", handle: listAudit },
];
