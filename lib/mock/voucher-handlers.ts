import { z } from "zod";
import type { FrontDesk, OrgRef, PayerTotal, PriceBasis, PriceChangeRow, PriceSection, SettlementList, SettlementSummary, SignatoryLoad, Verification, VoucherComparison, VoucherGroup, VoucherList, VoucherRequest, VoucherSpend } from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import { type CalendarDate, addDays, isCalendarDate, todayInLagos } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { previewRoute } from "@/lib/mock/approval-engine";
import { type Context, type MockRoute, type Result, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { peopleWho, readRequest } from "@/lib/mock/inbox-handlers";
import { lastDayOf, statusOf } from "@/lib/mock/leave";
import { notify } from "@/lib/mock/notify";
import { type MockRequest, askForMore, cancelRequest, checkRoomsAgain, currentStep, holderOf, sendAgain, skipRest, startRequest, toDetail } from "@/lib/mock/requests";
import { type MockStore, findNode, orgPath, toRef } from "@/lib/mock/store";
import {
  type MockVoucher, atGuestHouse, balanceOf, chargedOn, correctRooms, departmentOf, departmentsFor, isVoucher, itemsFor, mayUse, payerKey, payerName, priceRequest, roomCharges, toPricedItem, toVoucherItem, voucherActions,
  voucherStatus, vouchers, waitingTopUp,
} from "@/lib/mock/vouchers";
import type { Permission } from "@/lib/permissions";
import { applyCharge } from "@/modules/vouchers/pricing";
import { BASES, GROUPS, GROUP_IDS, MAX_COUNT, SECTION_IDS, changeNeeds, checkInLimits, checkVoucher, hasPrice, isEstimate, readCode, toRequest, workOut } from "@/modules/vouchers/rules";

const asErrors = (errors: Record<string, string>) => Object.fromEntries(Object.entries(errors).map(([name, message]) => [name, [message]]));
const maybeDate = z.string().refine(isCalendarDate).nullable().catch(null);
const maybeNumber = z.number().nullable().catch(null);
const now = () => new Date().toISOString();
const act = ({ session }: Context) => ({ byId: session.person.id, at: now() });
const newestFirst = (a: MockRequest, b: MockRequest) => b.submittedAt.localeCompare(a.submittedAt) || b.id.localeCompare(a.id);
const visible = ({ store, session }: Context) => vouchers(store).filter((request) => mayUse(store, session, request, "voucher.view") || request.requesterId === session.person.id);

// ---- Asking for a voucher

const getFormInfo = ({ store, session, query }: Context): Result => {
  if (!session.can("voucher.create")) throw forbidden();
  const before = vouchers(store).find((request) => request.id === query.get("requestId") && request.requesterId === session.person.id);
  return { body: { data: { departments: departmentsFor(store, session), items: itemsFor(store, before?.info.prices) } } };
};

const itemId = z.string().default("");
const requestSchema = z.object({
  org_node_id: z.string().default(""),
  guests: z.array(z.string()).max(50, "Use 50 guests or fewer.").default([]),
  checkIn: maybeDate,
  checkOut: maybeDate,
  rooms: z.array(z.object({ itemId, count: maybeNumber })).max(50).default([]),
  halls: z.array(z.object({ itemId, start: maybeDate, end: maybeDate })).max(50).default([]),
  meals: z.array(z.object({ itemId, count: maybeNumber, days: maybeNumber })).max(50).default([]),
  kitchen: z.array(z.object({ itemId, count: maybeNumber })).max(50).default([]),
  other: z.array(z.object({ itemId, count: maybeNumber, amount: z.int().nullable().catch(null) })).max(50).default([]),
  payer: z.enum(["department", "central"]).nullable().catch(null),
});

/** Checks a voucher with the same rules as the form, then that everybody who has to sign exists. */
function readInput({ store, session, body }: Context, before?: MockVoucher) {
  const { guests, ...input } = parse(requestSchema, body);
  const values = { ...input, guests: guests.map((name) => ({ name })) };
  const items = itemsFor(store, before?.info.prices);
  const errors = checkVoucher(values, { departments: departmentsFor(store, session), items }, todayInLagos());
  if (Object.keys(errors).length > 0) throw invalid(asErrors(errors));
  const request: VoucherRequest = toRequest(values);
  const priced = priceRequest(store, request, before?.info.prices);
  if (!Number.isSafeInteger(priced.amount)) throw invalid({ services: ["This total is too large. Check the figures."] });
  const route = previewRoute(store, { module: "voucher", orgNodeId: request.org_node_id, requesterId: session.person.id, amount: priced.amount });
  if (!route?.canSubmit) throw invalid({ form: [route?.problem ?? "No approval rule covers this voucher. Ask BIG ICT to add one."] });
  if (peopleWho(store, "voucher.charge").length === 0) throw invalid({ form: ["Nobody at the guest house can confirm rooms. Ask BIG ICT to assign someone."] });
  return priced;
}

const tellHolder = (store: MockStore, request: MockVoucher, title: string) => notify(store, holderOf(store, request, currentStep(request)!)!, "approval_waiting", title, `/approvals?item=${request.id}`);
const askRooms = (store: MockStore, request: MockVoucher) => tellHolder(store, request, `Guest voucher ${request.id} needs its rooms confirmed`);

/** The first online number follows the last paper form. After that it counts on. */
function nextNumber(store: MockStore): string {
  const highest = Math.max(0, ...vouchers(store).map(({ id }) => Number(id.slice(3))));
  return `GV-${String(Math.max(Number(store.settings.vouchers.nextNumber.value), highest + 1)).padStart(4, "0")}`;
}

const addVoucher = (context: Context): Result => {
  const { store, session } = context;
  if (!session.can("voucher.create")) throw forbidden();
  const input = readInput(context);
  const request = startRequest(store, { id: nextNumber(store), org_node_id: input.info.request.org_node_id, requesterId: session.person.id, submittedAt: now(), ...input }) as MockVoucher;
  store.requests.push(request);
  store.drafts.delete(`${session.person.id}/voucher`);
  askRooms(store, request);
  return { status: 201, body: { data: toDetail(store, request, session) } };
};

// ---- What happens to one voucher

function readFor(context: Context, ...actions: ReturnType<typeof voucherActions>): MockVoucher {
  const request = readRequest(context);
  if (!isVoucher(request)) throw notFound();
  const allowed = voucherActions(context.store, request, context.session);
  if (!actions.some((action) => allowed.includes(action))) throw forbidden();
  return request;
}
const answer = ({ store, session }: Context, request: MockVoucher): Result => ({ body: { data: toDetail(store, request, session) } });
const tell = (store: MockStore, personId: string, request: MockVoucher, title: string) => notify(store, personId, "voucher_update", title, `/vouchers/${request.id}`);
const tellAll = (store: MockStore, permission: Permission, request: MockVoucher, title: string) => {
  for (const personId of peopleWho(store, permission)) tell(store, personId, request, title);
};
const happened = (message: string, min: CalendarDate) =>
  text(message).refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.").superRefine((date, check) => {
    const problem = isCalendarDate(date) ? dateProblem(date, { min, max: todayInLagos() }) : null;
    if (problem) check.addIssue({ code: "custom", message: problem });
  });

/** Changes a returned voucher and sends it again, or changes one that is approved. */
const changeVoucher = (context: Context): Result => {
  const { store, session } = context;
  const request = readFor(context, "edit", "change");
  const wasApproved = request.status === "approved";
  const input = readInput(context, request);
  const needs = changeNeeds({ request: request.info.request, total: request.amount ?? 0 }, { request: input.info.request, total: input.amount });
  request.org_node_id = input.info.request.org_node_id;
  if (!wasApproved || needs.signatures) {
    sendAgain(store, request, input, now(), !wasApproved || needs.rooms);
    if (request.status === "awaiting_room_check") askRooms(store, request);
    else tellHolder(store, request, `Guest voucher ${request.id} needs your approval`);
  } else {
    Object.assign(request, input);
    if (needs.rooms) {
      checkRoomsAgain(store, request, now());
      askRooms(store, request);
    }
  }
  // A paper copy printed before the change no longer checks out.
  if (wasApproved) request.verifyToken = crypto.randomUUID();
  store.drafts.delete(`${session.person.id}/voucher-${request.id}`);
  return answer(context, request);
};

const cancel = (context: Context): Result => {
  const { store } = context;
  const request = readFor(context, "cancel");
  const step = currentStep(request);
  const told = new Set([...request.steps.flatMap(({ actedById }) => actedById ?? []), ...(step ? [holderOf(store, request, step)!] : [])]);
  cancelRequest(request);
  for (const personId of told) tell(store, personId, request, `Guest voucher ${request.id} was cancelled`);
  return answer(context, request);
};

const checkIn = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "check_in");
  const { on, roomNumbers } = parse(z.object({
    on: happened("Enter the date the guest arrived.", checkInLimits(request.info.start, todayInLagos()).min),
    roomNumbers: z.string().trim().max(60, "Shorten this to 60 characters or fewer.").default(""),
  }), body);
  request.info.checkedIn = { ...act(context), on, roomNumbers: roomNumbers || null };
  request.info.charges = roomCharges(store, request, act(context));
  tell(store, request.requesterId, request, `Your guest on voucher ${request.id} has checked in`);
  return answer(context, request);
};

const addCharge = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "charge");
  const count = z.int({ error: "Enter a whole number, 1 or more." }).min(1, "Enter a whole number, 1 or more.").max(MAX_COUNT, "Enter 1,000 or fewer.").nullable().default(null);
  const input = parse(z.object({ itemId: text("Choose what to charge."), count, times: count, amount: z.int().positive("Enter an amount above zero.").nullable().default(null), paidByGuest: z.boolean().default(false) }), body);
  const item = itemsFor(store, request.info.prices).find(({ id, active }) => id === input.itemId && active);
  if (!item) throw invalid({ itemId: ["Choose what to charge."] });
  if (!hasPrice(item)) throw invalid({ itemId: [`${item.name} has no price set.`] });
  const line = workOut(item, input);
  if (!line) throw invalid(isEstimate(item) ? { amount: ["Enter an amount."] } : { count: ["Enter a quantity."] });
  if (!input.paidByGuest) {
    const result = applyCharge(balanceOf(request), line.amount);
    if (!result.accepted) throw invalid({ form: [`This is ${formatMoney(result.shortBy)} more than the ${formatMoney(result.balance)} left on the voucher. Ask for a top-up, or mark it as paid by the guest.`] });
  }
  request.info.charges.push({ ...act(context), id: `${request.id}-${crypto.randomUUID()}`, section: item.section, description: item.name, ...line, paidByGuest: input.paidByGuest, room: null, removed: null });
  return { ...answer(context, request), status: 201 };
};

const removeCharge = (context: Context): Result => {
  const { params, body } = context;
  const request = readFor(context, "charge");
  const charge = request.info.charges.find(({ id }) => id === params.chargeId);
  if (!charge || charge.removed || charge.room) throw notFound();
  const { reason } = parse(z.object({ reason: text("Write why this charge is wrong.").max(300, "Shorten the reason to 300 characters or fewer.") }), body);
  charge.removed = { ...act(context), reason };
  return answer(context, request);
};

const askTopUp = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "top_up");
  const { amount, reason } = parse(z.object({
    amount: z.int({ error: "Enter the extra amount." }).positive("Enter an amount above zero.").max(1_000_000_000_00, "This amount is too large. Check the figure."),
    reason: text("Write why more is needed.").max(500, "Shorten the reason to 500 characters or fewer."),
  }), body);
  const route = previewRoute(store, { module: "voucher", orgNodeId: request.org_node_id, requesterId: request.requesterId, amount: (request.amount ?? 0) + amount });
  if (!route?.canSubmit) throw invalid({ form: [route?.problem ?? "No approval rule covers this top-up."] });
  request.info.topUps.push({ ...act(context), id: `${request.id}-T${request.info.topUps.length + 1}`, amount, reason, state: "waiting" });
  askForMore(store, request, (request.amount ?? 0) + amount, now());
  tellHolder(store, request, `A top-up of guest voucher ${request.id} needs your approval`);
  tell(store, request.requesterId, request, `The guest house asked for a top-up of voucher ${request.id}`);
  return { ...answer(context, request), status: 201 };
};

const checkOut = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "check_out");
  const { info } = request;
  const { on } = parse(z.object({ on: happened("Enter the date the guest left.", info.checkedIn!.on) }), body);
  const topUp = waitingTopUp(info);
  if (topUp) {
    topUp.state = "withdrawn";
    skipRest(request, "Skipped: the guest checked out");
  }
  correctRooms(store, request, on);
  info.checkedOut = { ...act(context), on };
  const bill = chargedOn(info);
  tell(store, request.requesterId, request, bill > 0 ? `Your guest on voucher ${request.id} has checked out. The bill is ready` : `Your guest on voucher ${request.id} has checked out. There is nothing to pay`);
  if (bill > 0) tellAll(store, "voucher.settle", request, `The bill for guest voucher ${request.id} is ready to settle`);
  return answer(context, request);
};

const settle = (context: Context): Result => {
  const { store, body } = context;
  const request = readFor(context, "settle");
  const bill = chargedOn(request.info);
  const input = parse(z.object({
    amount: z.int({ error: "Enter the amount paid." }).refine((amount) => amount === bill, `Enter the full bill, ${formatMoney(bill)}.`),
    on: happened("Enter the date of the payment.", request.info.checkedOut!.on),
    reference: text("Enter the payment reference.").max(100, "Shorten the reference to 100 characters or fewer."),
  }), body);
  request.info.settlement = { ...act(context), ...input };
  for (const personId of new Set([request.requesterId, ...peopleWho(store, "voucher.charge")])) tell(store, personId, request, `Guest voucher ${request.id} is settled`);
  return answer(context, request);
};

// ---- Lists

function readRange(query: URLSearchParams) {
  const read = (name: string) => { const value = query.get(name); return value && isCalendarDate(value) ? value : null; };
  return { from: read("from"), to: read("to") };
}

const list = (context: Context): Result => {
  const { store, session, query } = context;
  if (!session.can("voucher.view") && !session.can("voucher.create")) throw forbidden();
  const group = parse(z.enum(GROUP_IDS as [VoucherGroup, ...VoucherGroup[]], { error: "Choose a list." }), query.get("group") ?? "all");
  const { from, to } = readRange(query);
  const department = query.get("department");
  const payer = query.get("payer");
  const all = visible(context);
  // The dates keep every stay that shares a day with them.
  const filtered = all.filter((request) =>
    (!department || request.org_node_id === department) && (!payer || request.info.request.payer === payer) && (!from || request.info.end >= from) && (!to || request.info.start <= to));
  const inGroup = (name: VoucherGroup) => { const { statuses } = GROUPS[name]; return filtered.filter((request) => !statuses || statuses.includes(voucherStatus(request))); };
  const page = paginate(inGroup(group).sort(newestFirst), query);
  const departments = [...new Set(all.map(({ org_node_id }) => org_node_id))].map<OrgRef>((id) => ({ id, name: findNode(store, id)?.name ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  const counts = Object.fromEntries(GROUP_IDS.map((name) => [name, inGroup(name).length])) as Record<VoucherGroup, number>;
  return { body: { data: page.data.map((request) => toVoucherItem(store, request)), meta: { ...page.meta, counts, departments } } satisfies VoucherList };
};

const requireDesk = ({ store, session }: Context) => { if (!atGuestHouse(store, session, "voucher.charge")) throw forbidden(); };
const AHEAD = 7;
const getFrontDesk = (context: Context): Result => {
  requireDesk(context);
  const { store } = context;
  const latest = addDays(todayInLagos(), AHEAD);
  const withStatus = (status: string) => vouchers(store).filter((request) => voucherStatus(request) === status);
  const data: FrontDesk = {
    arriving: withStatus("approved").filter(({ info }) => info.start <= latest).sort((a, b) => a.info.start.localeCompare(b.info.start)).map((request) => toVoucherItem(store, request)),
    staying: withStatus("checked_in").sort((a, b) => a.info.end.localeCompare(b.info.end)).map((request) => toVoucherItem(store, request)),
  };
  return { body: { data } };
};

/** Finds a voucher by a scanned code or a typed number. */
const lookUp = (context: Context): Result => {
  requireDesk(context);
  const code = readCode(parse(z.object({ code: text("Enter a voucher number.") }), context.body).code);
  if (!code) throw invalid({ code: ["This is not a guest voucher code."] });
  const found = vouchers(context.store).find((request) => ("id" in code ? request.id === code.id : request.verifyToken === code.token));
  if (!found) throw invalid({ code: ["id" in code ? `There is no voucher ${code.id}. Check the number.` : "This code matches no current voucher. It may be from an older copy."] });
  return { body: { data: { id: found.id } } };
};

const requireSettle = ({ store, session }: Context) => { if (!atGuestHouse(store, session, "voucher.settle")) throw forbidden(); };
const byCheckOut = (a: MockVoucher, b: MockVoucher) => a.info.checkedOut!.on.localeCompare(b.info.checkedOut!.on);
const unpaid = (requests: MockVoucher[]) => requests.filter((request) => voucherStatus(request) === "awaiting_settlement").sort(byCheckOut);

function owedByPayer(store: MockStore, requests: MockVoucher[]): PayerTotal[] {
  const payers = new Map<string, PayerTotal>();
  for (const request of unpaid(requests)) {
    const payer = payerKey(request);
    // Oldest first, so the first bill of a payer is the oldest one.
    const row = payers.get(payer) ?? { payer, name: payerName(store, request), bills: 0, amount: 0, oldest: request.info.checkedOut!.on };
    payers.set(payer, { ...row, bills: row.bills + 1, amount: row.amount + chargedOn(request.info) });
  }
  return [...payers.values()].sort((a, b) => b.amount - a.amount);
}

const listSettlement = (context: Context): Result => {
  requireSettle(context);
  const { store, query } = context;
  const tab = parse(z.enum(["waiting", "settled"], { error: "Choose a list." }), query.get("tab") ?? "waiting");
  const payer = query.get("payer");
  const open = unpaid(vouchers(store));
  const closed = vouchers(store).filter(({ info }) => info.settlement).sort((a, b) => b.info.settlement!.on.localeCompare(a.info.settlement!.on));
  const page = paginate((tab === "waiting" ? open : closed).filter((request) => !payer || payerKey(request) === payer), query);
  return { body: { data: page.data.map((request) => toVoucherItem(store, request)), meta: { ...page.meta, counts: { waiting: open.length, settled: closed.length }, payers: owedByPayer(store, vouchers(store)) } } satisfies SettlementList };
};

const getSettlementSummary = (context: Context): Result => {
  requireSettle(context);
  const { store } = context;
  const bills = unpaid(vouchers(store)).map((request) => ({ id: request.id, amount: chargedOn(request.info), payer: payerName(store, request) }));
  return { body: { data: { count: bills.length, total: bills.reduce((sum, bill) => sum + bill.amount, 0), oldest: bills.slice(0, 3) } satisfies SettlementSummary } };
};

// ---- Reports

const requireView = ({ session }: Context) => { if (!session.can("voucher.view")) throw forbidden(); };
const wasApproved = (request: MockVoucher) => request.status === "approved" && voucherStatus(request) !== "expired";

/** Approved vouchers and what was really used, by department, guest or month of check-in. */
const reportSpend = (context: Context): Result => {
  requireView(context);
  const { store, query } = context;
  const by = parse(z.enum(["department", "guest", "month"], { error: "Choose a report." }), query.get("by") ?? "department");
  const rows = new Map<string, VoucherSpend>();
  for (const request of visible(context).filter(wasApproved)) {
    const { info } = request;
    const month = info.start.slice(0, 7);
    // A voucher for several guests counts once for each of them.
    const keys = by === "department" ? [[request.org_node_id, departmentOf(store, request)]] : by === "month" ? [[month, month]] : info.request.guests.map((name) => [name.toLowerCase(), name]);
    for (const [id, name] of keys) {
      const row = rows.get(id) ?? { id, name, vouchers: 0, nights: 0, approved: 0, actual: 0 };
      rows.set(id, { ...row, vouchers: row.vouchers + 1, nights: row.nights + info.nights, approved: row.approved + (request.amount ?? 0), actual: row.actual + chargedOn(info) });
    }
  }
  return { body: paginate([...rows.values()].sort((a, b) => (by === "month" ? b.id.localeCompare(a.id) : b.approved - a.approved || a.name.localeCompare(b.name))), query) };
};

const reportComparison = (context: Context): Result => {
  requireView(context);
  const rows = visible(context).filter(({ info }) => info.checkedOut).sort((a, b) => byCheckOut(b, a));
  const page = paginate(rows, context.query);
  return { body: { ...page, data: page.data.map<VoucherComparison>((request) => ({ id: request.id, guests: request.info.request.guests, department: departmentOf(context.store, request), checkedOutOn: request.info.checkedOut!.on, approved: request.amount ?? 0, actual: chargedOn(request.info) })) } };
};

const reportWaiting = (context: Context): Result => {
  requireView(context);
  const { store, query } = context;
  const rows = new Map<string, SignatoryLoad>();
  for (const request of visible(context)) {
    const step = currentStep(request);
    const holder = step && holderOf(store, request, step);
    if (!holder) continue;
    const id = `${holder}/${step.role}`;
    const row = rows.get(id) ?? { id, name: toRef(store, holder)!.name, role: step.role, vouchers: 0, amount: 0, oldest: step.waitingSince! };
    rows.set(id, { ...row, vouchers: row.vouchers + 1, amount: row.amount + (request.amount ?? 0), oldest: row.oldest < step.waitingSince! ? row.oldest : step.waitingSince! });
  }
  return { body: paginate([...rows.values()].sort((a, b) => a.oldest.localeCompare(b.oldest)), query) };
};

const reportOwed = (context: Context): Result => {
  requireView(context);
  return { body: paginate(owedByPayer(context.store, visible(context)), context.query) };
};

const reportPriceChanges = (context: Context): Result => {
  const { store, session, query } = context;
  if (!session.can("voucher.price.view")) throw forbidden();
  const rows = store.voucherPrices.flatMap((item) =>
    item.history.map<PriceChangeRow>((change, index) => ({ id: `${item.id}-${index}`, item: item.name, section: item.section, previous: item.history[index - 1]?.amount ?? null, price: change.amount, validFrom: change.validFrom, changedBy: change.changedBy, changedAt: change.changedAt })));
  return { body: paginate(rows.sort((a, b) => b.changedAt.localeCompare(a.changedAt) || a.item.localeCompare(b.item)), query) };
};

// ---- Prices

const PRICE_VIEWERS: Permission[] = ["voucher.create", "voucher.view", "voucher.charge", "voucher.price.view"];
const listPrices = ({ store, session, query }: Context): Result => {
  if (!PRICE_VIEWERS.some((permission) => session.can(permission))) throw forbidden();
  return { body: paginate(store.voucherPrices.map((item) => toPricedItem(item, session.can("voucher.price.view", { orgPath: orgPath(store, item.org_node_id) }))), query) };
};

const newPrice = () => z.int({ error: "Enter the new price." }).positive("Enter a price above zero.").max(1_000_000_000_00, "This price is too large. Check the figure.");
const startDate = () =>
  text("Choose a start date.").refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.").superRefine((date, check) => {
    const problem = isCalendarDate(date) ? dateProblem(date, { min: todayInLagos() }) : null;
    if (problem) check.addIssue({ code: "custom", message: problem });
  });
const requirePrices = ({ store, session }: Context, permission: Permission) => { if (!atGuestHouse(store, session, permission)) throw forbidden(); };
function readItem(context: Context) {
  requirePrices(context, "voucher.price.edit");
  const item = context.store.voucherPrices.find(({ id }) => id === context.params.id);
  if (!item) throw notFound();
  return item;
}
const itemName = (store: MockStore, exceptId?: string) =>
  text("Enter a name.").max(60, "Shorten the name to 60 characters or fewer.").refine((name) => !store.voucherPrices.some((item) => item.id !== exceptId && item.name.toLowerCase() === name.toLowerCase()), "Another item has this name. Choose a different one.");

const changePrice = (context: Context): Result => {
  const item = readItem(context);
  if (isEstimate(item)) throw invalid({ amount: [`${item.name} is estimated on each voucher, so it has no set price.`] });
  const change = parse(z.object({ amount: newPrice(), validFrom: startDate() }), context.body);
  item.history.push({ ...change, changedBy: context.session.person.name, changedAt: now() });
  return { status: 201, body: { data: toPricedItem(item, true) } };
};

const readBasis = (section: PriceSection, basis: PriceBasis) => { if (!BASES[section].includes(basis)) throw invalid({ basis: ["Choose how this is charged."] }); };
const basis = z.enum(["per_night", "per_day", "per_person", "per_item", "estimate"], { error: "Choose how this is charged." });

const addItem = (context: Context): Result => {
  requirePrices(context, "voucher.price.create");
  const { store, session, body } = context;
  const input = parse(z.object({ section: z.enum(SECTION_IDS as [PriceSection, ...PriceSection[]], { error: "Choose a category." }), name: itemName(store), basis, amount: newPrice().nullable().default(null) }), body);
  readBasis(input.section, input.basis);
  const item = {
    id: crypto.randomUUID(), org_node_id: "guest-house", section: input.section, name: input.name, basis: input.basis, active: true,
    history: input.amount === null || input.basis === "estimate" ? [] : [{ amount: input.amount, validFrom: todayInLagos(), changedBy: session.person.name, changedAt: now() }],
  };
  store.voucherPrices.push(item);
  return { status: 201, body: { data: toPricedItem(item, true) } };
};

const changeItem = (context: Context): Result => {
  const item = readItem(context);
  const input = parse(z.object({ name: itemName(context.store, item.id).optional(), basis: basis.optional(), active: z.boolean().optional() }), context.body);
  if (input.basis) readBasis(item.section, input.basis);
  Object.assign(item, JSON.parse(JSON.stringify(input)));
  return { body: { data: toPricedItem(item, true) } };
};

// ---- The public check page

const REASONS: Partial<Record<string, string>> = { cancelled: "It was cancelled.", expired: "It has expired.", awaiting_settlement: "It has already been used.", settled: "It has already been used." };
/** For anybody with a printed document. It never says a name or an amount. */
const verify: Extract<MockRoute, { public: true }>["handle"] = ({ store, params }) => {
  const request = store.requests.find((item) => item.verifyToken === params.token);
  if (!request || request.info.kind === "requisition") throw notFound();
  const { info } = request;
  const status = statusOf(request);
  // Nothing is printed before the last approval, so a code from then says nothing.
  if (request.status !== "approved" && request.status !== "cancelled") throw notFound();
  const isValid = info.kind === "leave" ? request.status === "approved" : status === "approved" || status === "checked_in";
  const data: Verification = { kind: info.kind, reference: request.id, isValid, reason: isValid ? null : (REASONS[status] ?? "It is no longer in use."), start: info.start, end: info.kind === "leave" ? lastDayOf(info) : info.end };
  return { body: { data } };
};

export const voucherRoutes: MockRoute[] = [
  { method: "GET", path: "/vouchers/form", handle: getFormInfo },
  { method: "GET", path: "/vouchers/front-desk", handle: getFrontDesk },
  { method: "POST", path: "/vouchers/lookup", handle: lookUp },
  { method: "GET", path: "/vouchers/settlement", handle: listSettlement },
  { method: "GET", path: "/vouchers/settlement-summary", handle: getSettlementSummary },
  { method: "GET", path: "/vouchers/reports/spend", handle: reportSpend },
  { method: "GET", path: "/vouchers/reports/comparison", handle: reportComparison },
  { method: "GET", path: "/vouchers/reports/waiting", handle: reportWaiting },
  { method: "GET", path: "/vouchers/reports/owed", handle: reportOwed },
  { method: "GET", path: "/vouchers/reports/prices", handle: reportPriceChanges },
  { method: "GET", path: "/vouchers", handle: list },
  { method: "POST", path: "/vouchers", handle: addVoucher },
  { method: "PUT", path: "/vouchers/:id", handle: changeVoucher },
  { method: "POST", path: "/vouchers/:id/cancel", handle: cancel },
  { method: "POST", path: "/vouchers/:id/check-in", handle: checkIn },
  { method: "POST", path: "/vouchers/:id/charges", handle: addCharge },
  { method: "POST", path: "/vouchers/:id/charges/:chargeId/remove", handle: removeCharge },
  { method: "POST", path: "/vouchers/:id/top-ups", handle: askTopUp },
  { method: "POST", path: "/vouchers/:id/check-out", handle: checkOut },
  { method: "POST", path: "/vouchers/:id/settlement", handle: settle },
  { method: "GET", path: "/voucher-prices", handle: listPrices },
  { method: "POST", path: "/voucher-prices", handle: addItem },
  { method: "PATCH", path: "/voucher-prices/:id", handle: changeItem },
  { method: "POST", path: "/voucher-prices/:id/changes", handle: changePrice },
  { method: "GET", path: "/verify/:token", public: true, handle: verify },
];
