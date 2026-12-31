import type { OrgRef, PricedItem, PriceSection, RequestStatus, VoucherAction, VoucherDecisionInfo, VoucherItem, VoucherPayer, VoucherRequest, VoucherSection } from "@/lib/api/types";
import { type CalendarDate, todayInLagos } from "@/lib/dates";
import type { Session } from "@/lib/mock/http";
import { type MockRequest, currentStep, holderOf, toItem } from "@/lib/mock/requests";
import type { MockPricedItem } from "@/lib/mock/seed/voucher-prices";
import { type MockStore, findNode, orgPath, toRef } from "@/lib/mock/store";
import type { Permission } from "@/lib/permissions";
import { priceOn } from "@/modules/vouchers/pricing";
import { CENTRAL_ACCOUNT, nightsToCharge, sectionsOf, toValues, totalsOf, workOut } from "@/modules/vouchers/rules";

type Act = { byId: string; at: string };
export type MockCharge = Act & {
  id: string;
  section: PriceSection;
  description: string;
  working: string | null;
  amount: number;
  paidByGuest: boolean;
  /** Rooms are charged at check-in for the approved nights. */
  room: { itemId: string; count: number } | null;
  removed: (Act & { reason: string }) | null;
};
export type VoucherInfo = {
  kind: "voucher";
  start: CalendarDate;
  end: CalendarDate;
  request: VoucherRequest;
  /** The prices it was sent with, by item. A later price change does not reach it. */
  prices: Record<string, number>;
  nights: number;
  sections: VoucherSection[];
  checkedIn: (Act & { on: CalendarDate; roomNumbers: string | null }) | null;
  charges: MockCharge[];
  topUps: (Act & { id: string; amount: number; reason: string; state: VoucherDecisionInfo["topUps"][number]["state"] })[];
  checkedOut: (Act & { on: CalendarDate }) | null;
  settlement: (Act & { amount: number; on: CalendarDate; reference: string }) | null;
};
export type MockVoucher = MockRequest & { info: VoucherInfo };

export const isVoucher = (request: MockRequest): request is MockVoucher => request.info.kind === "voucher";
export const vouchers = (store: MockStore) => store.requests.filter(isVoucher);
export const GUEST_HOUSE = "guest-house";

/** A voucher belongs to the department that raised it and to the guest house that serves it. */
export const mayUse = (store: MockStore, { can }: Pick<Session, "can">, request: Pick<MockRequest, "org_node_id">, permission: Permission) =>
  can(permission, { orgPath: orgPath(store, request.org_node_id) }) || can(permission, { orgPath: orgPath(store, GUEST_HOUSE) });
export const atGuestHouse = (store: MockStore, { can }: Pick<Session, "can">, permission: Permission) => can(permission, { orgPath: orgPath(store, GUEST_HOUSE) });

// ---- Prices

export function toPricedItem({ history, ...item }: MockPricedItem, showHistory: boolean, kept: Record<string, number> = {}): PricedItem {
  return { ...item, price: item.basis === "estimate" ? null : (kept[item.id] ?? priceOn(history, todayInLagos())), ...(showHistory ? { history: [...history] } : {}) };
}
/** What can go on a voucher. `kept` are the prices of one that is already sent. */
export const itemsFor = (store: MockStore, kept?: Record<string, number>) => store.voucherPrices.map((item) => toPricedItem(item, false, kept));

/** Works out a checked request, and keeps the prices it used. */
export function priceRequest(store: MockStore, request: VoucherRequest, kept: Record<string, number> = {}): { info: VoucherInfo; amount: number } {
  const items = itemsFor(store, kept);
  const values = toValues(request);
  const { nights, grandTotal } = totalsOf(values, items);
  return {
    amount: grandTotal,
    info: {
      kind: "voucher", start: request.checkIn, end: request.checkOut, request, nights,
      prices: Object.fromEntries(items.flatMap(({ id, price }) => (price === null ? [] : [[id, price]]))),
      sections: sectionsOf(values, items),
      checkedIn: null, charges: [], topUps: [], checkedOut: null, settlement: null,
    },
  };
}

// ---- Where a voucher has got to

export const chargedOn = ({ charges }: VoucherInfo) => charges.reduce((sum, charge) => sum + (charge.removed || charge.paidByGuest ? 0 : charge.amount), 0);
export const balanceOf = (request: MockVoucher) => (request.amount ?? 0) - chargedOn(request.info);
export const waitingTopUp = ({ topUps }: VoucherInfo) => topUps.find(({ state }) => state === "waiting") ?? null;

/** The stay moves an approved voucher on. One that nobody used by its check-out date has expired. */
export function voucherStatus(request: MockVoucher, today = todayInLagos()): RequestStatus {
  const { info } = request;
  if (request.status !== "approved") return request.status;
  if (info.settlement) return "settled";
  if (info.checkedOut) return chargedOn(info) === 0 ? "settled" : "awaiting_settlement";
  if (info.checkedIn) return "checked_in";
  return today > info.end ? "expired" : "approved";
}

export function voucherActions(store: MockStore, request: MockVoucher, session: Session, today = todayInLagos()): VoucherAction[] {
  const me = session.person.id;
  const status = voucherStatus(request, today);
  const isOwn = request.requesterId === me;
  const isDesk = atGuestHouse(store, session, "voucher.charge");
  const step = currentStep(request);
  const actions: VoucherAction[] = [];
  if (isOwn && status === "returned" && session.can("voucher.edit")) actions.push("edit");
  if (isOwn && status === "approved" && session.can("voucher.edit")) actions.push("change");
  if (isOwn && ["awaiting_room_check", "awaiting_signatures", "returned", "approved"].includes(status)) actions.push("cancel");
  if (status === "awaiting_room_check" && step && holderOf(store, request, step) === me && !isOwn) actions.push("check_rooms");
  if (isDesk && status === "approved" && today >= request.info.start) actions.push("check_in");
  if (isDesk && status === "checked_in") actions.push("charge", ...(waitingTopUp(request.info) ? [] : (["top_up"] as const)), "check_out");
  if (atGuestHouse(store, session, "voucher.settle") && status === "awaiting_settlement") actions.push("settle");
  if (["approved", "checked_in", "awaiting_settlement", "settled"].includes(status)) actions.push("print");
  return actions;
}

/** Charges the rooms for the approved nights, so that the balance shows what is left for everything else. */
export function roomCharges(store: MockStore, request: MockVoucher, act: Act): MockCharge[] {
  const items = itemsFor(store, request.info.prices);
  return request.info.request.rooms.map(({ itemId, count }, index) => {
    const item = items.find(({ id }) => id === itemId)!;
    return { ...act, id: `${request.id}-C${index + 1}`, section: "A", description: item.name, ...workOut(item, { count, times: request.info.nights, amount: null })!, paidByGuest: false, room: { itemId, count }, removed: null };
  });
}
/** Takes the nights nobody used off the room charges. */
export function correctRooms(store: MockStore, request: MockVoucher, on: CalendarDate) {
  const items = itemsFor(store, request.info.prices);
  const times = nightsToCharge(request.info.checkedIn!.on, on, request.info.nights);
  for (const charge of request.info.charges) {
    if (charge.room) Object.assign(charge, workOut(items.find(({ id }) => id === charge.room!.itemId)!, { count: charge.room.count, times, amount: null }));
  }
}

// ---- What the API returns

export const payerKey = (request: MockVoucher) => (request.info.request.payer === "central" ? "central" : request.org_node_id);
export const departmentOf = (store: MockStore, request: Pick<MockRequest, "org_node_id">) => findNode(store, request.org_node_id)?.name ?? "";
export const payerName = (store: MockStore, request: MockVoucher, payer: VoucherPayer = request.info.request.payer) => (payer === "central" ? CENTRAL_ACCOUNT : departmentOf(store, request));
const nameOf = (store: MockStore, id: string) => toRef(store, id)?.name ?? "";

const stayOf = (store: MockStore, { checkedIn, checkedOut }: VoucherInfo): VoucherDecisionInfo["stay"] =>
  checkedIn && {
    checkedInOn: checkedIn.on, checkedInBy: nameOf(store, checkedIn.byId), roomNumbers: checkedIn.roomNumbers,
    checkedOutOn: checkedOut?.on ?? null, checkedOutBy: checkedOut && nameOf(store, checkedOut.byId),
  };
const settlementOf = (store: MockStore, { settlement }: VoucherInfo): VoucherDecisionInfo["settlement"] => {
  if (!settlement) return null;
  const { byId, ...rest } = settlement;
  return { ...rest, by: nameOf(store, byId) };
};

export function toVoucherInfo(store: MockStore, request: MockVoucher, session: Session): VoucherDecisionInfo {
  const { info } = request;
  return {
    kind: "voucher", guests: info.request.guests, department: departmentOf(store, request), payer: payerName(store, request), nights: info.nights, sections: info.sections,
    request: request.requesterId === session.person.id ? info.request : null,
    stay: stayOf(store, info),
    charges: info.charges.map(({ byId, room, removed, ...charge }) => ({
      ...charge, isRoom: room !== null, by: nameOf(store, byId), removed: removed && { by: nameOf(store, removed.byId), at: removed.at, reason: removed.reason },
    })),
    charged: chargedOn(info), balance: balanceOf(request),
    topUps: info.topUps.map(({ byId, ...topUp }) => ({ ...topUp, by: nameOf(store, byId) })),
    settlement: settlementOf(store, info),
    actions: voucherActions(store, request, session),
    verifyToken: request.status === "approved" && voucherStatus(request) !== "expired" ? request.verifyToken : null,
  };
}

export function toVoucherItem(store: MockStore, request: MockVoucher): VoucherItem {
  const { info } = request;
  const name = (itemId: string) => store.voucherPrices.find(({ id }) => id === itemId)?.name ?? "";
  return {
    ...toItem(store, request), guests: info.request.guests, department: departmentOf(store, request), payer: payerName(store, request), nights: info.nights,
    rooms: info.request.rooms.map(({ itemId, count }) => `${count} × ${name(itemId)}`), stay: stayOf(store, info), charged: chargedOn(info), balance: balanceOf(request), settlement: settlementOf(store, info),
  };
}

/** Departments a person can raise a voucher for. */
export const departmentsFor = (store: MockStore, { can }: Pick<Session, "can">): OrgRef[] =>
  store.orgNodes.filter((node) => node.kind === "department" && can("voucher.create", { orgPath: node.path })).map(({ id, name }) => ({ id, name }));
