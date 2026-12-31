import { z } from "zod";
import type { ExitInfo, PayDetails, StaffDetail, StaffHistoryType } from "@/lib/api/types";
import { isCalendarDate, todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { type Permission, isWithin } from "@/lib/permissions";
import { type Context, type MockRoute, type Result, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { balancesOf, leaveRequests, toLeaveItem } from "@/lib/mock/leave";
import { currentStep, holderOf } from "@/lib/mock/requests";
import { lineManagerOf } from "@/lib/mock/managers";
import { handOverFiles } from "@/lib/mock/files";
import { type MockPerson, newAssignment } from "@/lib/mock/seed/people";
import { EXIT_TASKS, type StaffChange, type StaffRecord } from "@/lib/mock/seed/staff-records";
import { type MockStore, findNode, findPerson, nearest, orgPath } from "@/lib/mock/store";

const EMPLOYMENT = ["permanent", "contract", "casual", "student_worker", "intern"] as const;
const DOCUMENTS = ["appointment_letter", "identity", "certificate", "guarantor_form", "contract", "medical_certificate", "other"] as const;
const calendarDate = (message: string) => text(message).refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.");
const optionalDate = z.string().refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.").nullable().default(null);

export const toSummary = (store: MockStore, person: MockPerson) => {
  const { id, staffNo, name, jobTitle, org_node_id, employmentType, status } = person;
  return {
    id, staffNo, name, jobTitle, org_node_id, employmentType, status,
    department: nearest(store, org_node_id, ["department"]),
    unit: nearest(store, org_node_id, ["unit", "office", "school", "university"]),
  };
};

const mask = (value: string) => (value ? `•••• ${value.slice(-4)}` : "");
const masked = (pay: PayDetails): PayDetails => ({ ...pay, accountNumber: mask(pay.accountNumber), taxId: mask(pay.taxId), pensionPin: mask(pay.pensionPin) });

/** Puts changes into effect once their date has come. */
export function applyDueChanges(store: MockStore, today = todayInLagos()) {
  for (const [personId, record] of store.staffRecords) {
    const person = findPerson(store, personId)!;
    for (const entry of record.history) {
      if (!entry.change || entry.effectiveDate > today) continue;
      Object.assign(person, entry.change);
      entry.change = null;
    }
    // The last day is still a working day.
    if (record.exit && record.exit.lastDay < today && person.status === "active") {
      person.status = "ended";
      record.hasAccount = false;
      store.accounts.delete(person.id);
      handOverFiles(store, person);
    }
  }
}

function toDetail(context: Context, person: MockPerson): StaffDetail {
  const { store, session } = context;
  const record = store.staffRecords.get(person.id)!;
  const scope = { orgPath: orgPath(store, person.org_node_id) };
  const isOwn = person.id === session.person.id;
  const seesRecord = isOwn || session.can("staff.edit", scope);
  const { phone, emergencyContact, startDate, contractEnd, hasAccount, dateOfBirth, address, nextOfKin, exit } = record;
  return {
    ...toSummary(store, person),
    email: person.email, grade: person.grade, lineManager: lineManagerOf(store, person),
    phone, emergencyContact, startDate, contractEnd, hasAccount,
    personal: seesRecord ? { dateOfBirth, address, nextOfKin } : null,
    pay: isOwn || session.can("staff.sensitive.view", scope) ? masked(record.pay) : null,
    documents: seesRecord ? record.documents : null,
    history: record.history
      .map(({ change, ...entry }) => ({ ...entry, isPlanned: change !== null || (entry.type === "ended" && person.status === "active") }))
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || b.recordedAt.localeCompare(a.recordedAt)),
    exit: exit && seesRecord ? { ...exit, hasLeft: person.status === "ended" } : null,
  };
}

/** Finds the person, or gives the same answer for "missing" and "not allowed", so ids cannot be probed. */
function readPerson({ store, session, params }: Context, permission: "staff.view" | "staff.edit" | "staff.sensitive.view" | "leave.view", allowOwn = false): { person: MockPerson; record: StaffRecord } {
  applyDueChanges(store);
  const person = findPerson(store, params.id);
  const isOwn = allowOwn && params.id === session.person.id;
  if (!isOwn && !(person && session.can(permission, { orgPath: orgPath(store, person.org_node_id) }))) throw forbidden();
  const record = store.staffRecords.get(params.id);
  if (!person || !record) throw notFound();
  return { person, record };
}

const getStaffMember = (context: Context): Result => ({ body: { data: toDetail(context, readPerson(context, "staff.view", true).person) } });

const showPay = (context: Context): Result => {
  const { person, record } = readPerson(context, "staff.sensitive.view", true);
  context.store.sensitiveViews.push({ viewerId: context.session.person.id, personId: person.id, what: "pay", at: new Date().toISOString() });
  return { body: { data: record.pay } };
};

const getStaffLeave = (context: Context): Result => {
  const { store, query } = context;
  const { person } = readPerson(context, "leave.view", true);
  const requests = leaveRequests(store).filter((request) => request.requesterId === person.id).sort((a, b) => b.info.start.localeCompare(a.info.start));
  const page = paginate(requests.map((request) => toLeaveItem(store, request)), query);
  return { body: { data: { balances: balancesOf(store, person.id), requests: page.data }, meta: page.meta } };
};

const getFormInfo = ({ store, session }: Context): Result => {
  if (!session.can("staff.create") && !session.can("staff.edit")) throw forbidden();
  const { entitlements } = store.settings.leave;
  return { body: { data: { grades: entitlements.value.map((item) => item.grade), sampleGrades: entitlements.sample } } };
};

const phoneNumber = (message: string) => text(message).refine((value) => /^\+?[\d ]{10,17}$/.test(value), "Enter a phone number with 10 digits or more, for example 0800 000 0001.");
const contact = (who: string) => z.object({ name: text(`Enter the name of the ${who}.`), relationship: text("Enter how they are related."), phone: phoneNumber(`Enter a phone number for the ${who}.`) });
const documentInput = z.object({
  type: z.enum(DOCUMENTS, { error: "Choose the kind of document." }),
  fileId: text("Add the file."),
  fileName: text("Add the file."),
  expiresOn: optionalDate,
});
const DOCUMENT_NAMES: Record<(typeof DOCUMENTS)[number], string> = {
  appointment_letter: "Appointment letter", identity: "Identity document", certificate: "Certificate", guarantor_form: "Guarantor form",
  contract: "Contract", medical_certificate: "Medical certificate", other: "Other document",
};
const toDocument = ({ fileId, ...input }: z.infer<typeof documentInput>, addedBy: string) => ({
  ...input, id: fileId, name: DOCUMENT_NAMES[input.type], addedAt: new Date().toISOString(), addedBy,
});

const newStaffSchema = z.object({
  name: text("Enter the person's full name.").max(120, "Shorten the name to 120 characters or fewer."),
  phone: phoneNumber("Enter a phone number."),
  email: z.union([z.literal(""), z.email("Enter a full email address, for example name@example.com.")], { error: "Enter a full email address, for example name@example.com." }).default(""),
  dateOfBirth: optionalDate,
  address: text("Enter a home address."),
  nextOfKin: contact("next of kin"),
  emergencyContact: contact("emergency contact"),
  org_node_id: text("Choose a unit or department."),
  jobTitle: text("Enter a job title."),
  grade: text("Choose a grade."),
  employmentType: z.enum(EMPLOYMENT, { error: "Choose an employment type." }),
  startDate: calendarDate("Enter a start date."),
  contractEnd: optionalDate,
  pay: z.object({
    bankName: text("Enter the name of the bank."),
    accountName: text("Enter the name on the account."),
    accountNumber: text("Enter the account number.").regex(/^\d{10}$/, "An account number has 10 digits. Check it and enter it again."),
    taxId: z.string().trim().default(""),
    pensionProvider: z.string().trim().default(""),
    pensionPin: z.string().trim().default(""),
  }),
  documents: z.array(documentInput).default([]),
  createAccount: z.boolean().default(true),
});

/** A place where BIG staff work: a unit, office or department inside BIG. */
function requireWorkplace(store: MockStore, nodeId: string) {
  const node = findNode(store, nodeId);
  if (!node || !["unit", "office", "department"].includes(node.kind) || !isWithin(node.path, "big")) throw invalid({ org_node_id: ["Choose a unit or department."] });
  return node;
}
function requireGrade(store: MockStore, grade: string) {
  if (!store.settings.leave.entitlements.value.some((item) => item.grade === grade)) throw invalid({ grade: ["Choose a grade from the list."] });
}

const addStaffMember = (context: Context): Result => {
  const { store, session, body } = context;
  if (!session.can("staff.create")) throw forbidden();
  const { documents, createAccount, ...input } = parse(newStaffSchema, body);
  const node = requireWorkplace(store, input.org_node_id);
  if (!session.can("staff.create", { orgPath: node.path })) throw forbidden();
  requireGrade(store, input.grade);
  if (input.email && store.people.some((person) => person.email?.toLowerCase() === input.email.toLowerCase())) {
    throw invalid({ email: ["Someone already uses this email address. Check it, or search the directory first."] });
  }
  if (input.dateOfBirth && input.dateOfBirth >= todayInLagos()) throw invalid({ dateOfBirth: ["The date of birth is not in the past. Check it."] });
  if (input.contractEnd && input.contractEnd <= input.startDate) throw invalid({ contractEnd: ["The contract ends before it starts. Choose a later end date."] });

  const highest = Math.max(...store.people.map((person) => Number(person.staffNo?.slice(4) ?? 0)));
  const person: MockPerson = {
    id: crypto.randomUUID(),
    staffNo: `BIG-${String(highest + 1).padStart(4, "0")}`,
    name: input.name, email: input.email || null, jobTitle: input.jobTitle, org_node_id: node.id,
    employmentType: input.employmentType, status: "active", grade: input.grade, roles: [newAssignment({ roleId: "staff", orgNodeId: null, givenById: session.person.id, givenAt: new Date().toISOString() })],
  };
  const by = session.person.name;
  store.people.push(person);
  store.drafts.delete(`${session.person.id}/staff`);
  store.staffRecords.set(person.id, {
    phone: input.phone, emergencyContact: input.emergencyContact, dateOfBirth: input.dateOfBirth, address: input.address, nextOfKin: input.nextOfKin,
    startDate: input.startDate, contractEnd: input.contractEnd, hasAccount: createAccount, pay: input.pay,
    documents: documents.map((item) => toDocument(item, by)),
    history: [{ id: crypto.randomUUID(), type: "joined", title: `Joined ${node.name} as ${person.jobTitle}`, reason: null, effectiveDate: input.startDate, recordedBy: by, recordedAt: new Date().toISOString(), change: null }],
    exit: null,
  });
  return { status: 201, body: { data: toDetail(context, person) } };
};

const addDocument = (context: Context): Result => {
  const { person, record } = readPerson(context, "staff.edit");
  record.documents.push(toDocument(parse(documentInput, context.body), context.session.person.name));
  return { status: 201, body: { data: toDetail(context, person) } };
};

const changeSchema = z.object({
  type: z.enum(["transfer", "promotion", "grade_change"], { error: "Choose what changes." }),
  effectiveDate: calendarDate("Enter the date the change takes effect."),
  reason: text("Write a reason.").max(500, "Shorten the reason to 500 characters or fewer."),
  org_node_id: z.string().optional(),
  jobTitle: z.string().trim().optional(),
  grade: z.string().optional(),
});

/** Adds a dated entry. What was true before stays in the history. */
const changeEmployment = (context: Context): Result => {
  const { store, session } = context;
  const { person, record } = readPerson(context, "staff.edit");
  if (person.status === "ended") throw invalid({ form: ["This person's employment has ended, so it cannot be changed."] });
  const input = parse(changeSchema, context.body);
  if (input.effectiveDate < record.startDate) throw invalid({ effectiveDate: [`This person started on ${formatDate(record.startDate)}. Choose that date or later.`] });

  const { change, title } = describeChange(store, person, input);
  record.history.push({
    id: crypto.randomUUID(), type: input.type satisfies StaffHistoryType, title, reason: input.reason, effectiveDate: input.effectiveDate,
    recordedBy: session.person.name, recordedAt: new Date().toISOString(), change,
  });
  applyDueChanges(store);
  return { status: 201, body: { data: toDetail(context, person) } };
};

function describeChange(store: MockStore, person: MockPerson, input: z.infer<typeof changeSchema>): { change: StaffChange; title: string } {
  if (input.type === "transfer") {
    const node = requireWorkplace(store, input.org_node_id ?? "");
    if (node.id === person.org_node_id) throw invalid({ org_node_id: [`${person.name} already works there. Choose another place.`] });
    return { change: { org_node_id: node.id }, title: `Moved from ${findNode(store, person.org_node_id)!.name} to ${node.name}` };
  }
  if (input.type === "promotion") {
    if (!input.jobTitle) throw invalid({ jobTitle: ["Enter the new job title."] });
    if (input.jobTitle === person.jobTitle) throw invalid({ jobTitle: ["This is already their job title. Enter the new one."] });
    if (input.grade) requireGrade(store, input.grade);
    const withGrade = input.grade && input.grade !== person.grade ? `, ${input.grade}` : "";
    return { change: { jobTitle: input.jobTitle, ...(withGrade ? { grade: input.grade } : {}) }, title: `Promoted from ${person.jobTitle} to ${input.jobTitle}${withGrade}` };
  }
  requireGrade(store, input.grade ?? "");
  if (input.grade === person.grade) throw invalid({ grade: ["This is already their grade. Choose another one."] });
  return { change: { grade: input.grade }, title: `Grade changed from ${person.grade ?? "none"} to ${input.grade}` };
}

const waitingOn = (store: MockStore, personId: string) =>
  store.requests.filter((request) => {
    const step = currentStep(request);
    return step !== null && holderOf(store, request, step) === personId;
  }).length;

const getExitInfo = (context: Context): Result => {
  const { store } = context;
  const { person, record } = readPerson(context, "staff.edit");
  const info: ExitInfo = {
    tasks: record.exit?.tasks ?? EXIT_TASKS.map((task) => ({ ...task, done: false })),
    approvalsWaiting: waitingOn(store, person.id),
    leaveDaysLeft: balancesOf(store, person.id).find((balance) => balance.typeId === "annual")?.remaining ?? 0,
  };
  return { body: { data: info } };
};

const tasksSchema = z.object({ done: z.array(z.string()).default([]) });
const tasksWith = (done: string[]) => EXIT_TASKS.map((task) => ({ ...task, done: done.includes(task.id) }));

const endEmployment = (context: Context): Result => {
  const { store, session, body } = context;
  const { person, record } = readPerson(context, "staff.edit");
  if (person.id === session.person.id) throw invalid({ form: ["You cannot end your own employment. Ask another person in Group HR."] });
  if (record.exit) throw invalid({ form: ["The end of this employment is already recorded."] });
  const { lastDay, reason, done } = parse(tasksSchema.extend({ lastDay: calendarDate("Enter the last working day."), reason: text("Write a reason.") }), body);
  if (lastDay < record.startDate) throw invalid({ lastDay: [`This person started on ${formatDate(record.startDate)}. Choose that date or later.`] });
  const waiting = waitingOn(store, person.id);
  if (waiting > 0) throw invalid({ form: [`${waiting} ${waiting === 1 ? "request waits" : "requests wait"} for ${person.name} to decide. Assign a deputy in Profile first, then try again.`] });

  record.exit = { lastDay, reason, tasks: tasksWith(done) };
  record.history.push({ id: crypto.randomUUID(), type: "ended", title: "Employment ended", reason, effectiveDate: lastDay, recordedBy: session.person.name, recordedAt: new Date().toISOString(), change: null });
  applyDueChanges(store);
  return { status: 201, body: { data: toDetail(context, person) } };
};

const saveExitTasks = (context: Context): Result => {
  const { person, record } = readPerson(context, "staff.edit");
  if (!record.exit) throw notFound();
  record.exit.tasks = tasksWith(parse(tasksSchema, context.body).done);
  return { body: { data: toDetail(context, person) } };
};

/** Keeps only the name. The real API stores the file and checks it for viruses. */
const uploadFile = ({ body }: Context): Result => {
  const { name } = parse(z.object({ name: text("Choose a file.") }), body);
  return { status: 201, body: { data: { id: crypto.randomUUID(), name } } };
};

// ---- Unfinished forms

const draftKey = ({ session, params }: Context) => `${session.person.id}/${params.form}`;
const getDraft = (context: Context): Result => ({ body: { data: context.store.drafts.get(draftKey(context)) ?? null } });
const saveDraft = (context: Context): Result => {
  const { values } = parse(z.object({ values: z.record(z.string(), z.unknown()) }), context.body);
  const draft = { values, savedAt: new Date().toISOString() };
  context.store.drafts.set(draftKey(context), draft);
  return { body: { data: draft } };
};
/** Throwing away a request that was never sent needs the module's Delete permission. A sent form clears its own draft. */
const DRAFT_DELETE: [prefix: string, permission: Permission][] = [["leave", "leave.delete"], ["requisition", "requisition.delete"], ["voucher", "voucher.delete"], ["staff", "staff.delete"]];
const deleteDraft = (context: Context): Result => {
  const needed = DRAFT_DELETE.find(([prefix]) => context.params.form.startsWith(prefix))?.[1];
  if (needed && context.store.drafts.has(draftKey(context)) && !context.session.can(needed)) throw forbidden();
  context.store.drafts.delete(draftKey(context));
  return { status: 204 };
};

export const staffRoutes: MockRoute[] = [
  { method: "POST", path: "/staff", handle: addStaffMember },
  // Before /staff/:id, which would match it too.
  { method: "GET", path: "/staff/form", handle: getFormInfo },
  { method: "GET", path: "/staff/:id", handle: getStaffMember },
  { method: "GET", path: "/staff/:id/leave", handle: getStaffLeave },
  { method: "POST", path: "/staff/:id/pay/show", handle: showPay },
  { method: "POST", path: "/staff/:id/changes", handle: changeEmployment },
  { method: "POST", path: "/staff/:id/documents", handle: addDocument },
  { method: "GET", path: "/staff/:id/exit", handle: getExitInfo },
  { method: "POST", path: "/staff/:id/exit", handle: endEmployment },
  { method: "PUT", path: "/staff/:id/exit/tasks", handle: saveExitTasks },
  { method: "POST", path: "/files", handle: uploadFile },
  { method: "GET", path: "/me/drafts/:form", handle: getDraft },
  { method: "PUT", path: "/me/drafts/:form", handle: saveDraft },
  { method: "DELETE", path: "/me/drafts/:form", handle: deleteDraft },
];
