import type { ApprovalAction, OrgNode, VoucherRequest, RequestStatus, RequisitionTypeId } from "@/lib/api/types";
import { type CalendarDate, addDays, isoWeekday, todayInLagos } from "@/lib/dates";
import { type MockRequest, cancelRequest, currentStep, decide, sendAgain, startRequest } from "@/lib/mock/requests";
import type { MockAdvance, RequisitionInfo } from "@/lib/mock/requisitions";
import { type MockStore, findPerson } from "@/lib/mock/store";
import { type MockCharge, type MockVoucher, priceRequest, roomCharges } from "@/lib/mock/vouchers";

const HOUR = 3_600_000;
const naira = (amount: number) => Math.round(amount * 100);

export type { MockRequest };
export type MockSpendingLimit = {
  id: string;
  org_node_id: string;
  budgetLine: string;
  amount: number;
  /** Spent before BIG-EMS. Everything since is counted from the requests. */
  spentBefore: number;
  sample: boolean;
  history: { at: string; byId: string; from: number | null; to: number; reason: string }[];
};

/** Sample limits. In real use Finance types them in. */
export function seedSpendingLimits(nodes: OrgNode[]): MockSpendingLimit[] {
  const limits: MockSpendingLimit[] = [];
  const add = (org_node_id: string, budgetLine: string, amount: number, spentBefore: number) => {
    // The first figure for a unit and budget line stays.
    if (limits.some((limit) => limit.org_node_id === org_node_id && limit.budgetLine === budgetLine)) return;
    limits.push({ id: `SL-${String(limits.length + 1).padStart(4, "0")}`, org_node_id, budgetLine, amount: naira(amount), spentBefore: naira(spentBefore), sample: true, history: [] });
  };
  add("supermarket", "Shop supplies", 600_000, 185_000);
  add("supermarket", "Repairs", 650_000, 180_000);
  add("restaurants", "Kitchen equipment", 400_000, 150_000);
  add("restaurants", "Food items", 2_500_000, 900_000);
  add("guest-house", "Room supplies", 900_000, 340_000);
  add("block-industry", "Raw materials", 1_200_000_000, 90_000_000);
  add("water-industry", "Bottling supplies", 1_500_000, 610_000);
  add("food-outlets", "Food items", 1_200_000, 380_000);
  add("bookshop", "Shop supplies", 350_000, 90_000);
  add("group-office", "Office supplies", 500_000, 120_000);
  add("central-store", "Office supplies", 200_000, 45_000);
  for (const node of nodes) {
    if ((node.kind !== "unit" && node.kind !== "office") || node.id === "sample-unit") continue;
    add(node.id, "Repairs", 400_000, 60_000);
    add(node.id, "Petty cash", 300_000, 40_000);
  }
  return limits;
}

/** Hours ago, what was decided, and who signed if it was a deputy. */
type Decision = { hoursAgo: number; action?: ApprovalAction; comment?: string; by?: string };
type Common = { id: string; by: string; hoursAgo: number; decisions?: Decision[]; status?: RequestStatus };

/** Invented requests, dated around today. Every approver on the demo sign-in page has one waiting. */
export function seedRequests(store: MockStore, now: Date): MockRequest[] {
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR).toISOString();
  const today = todayInLagos(now);
  const monday = addDays(today, 1 - isoWeekday(today));
  /** A weekday (1 is Monday) some weeks from this one. */
  const day = (week: number, weekday: number): CalendarDate => addDays(monday, week * 7 + weekday - 1);

  const add = ({ id, by, hoursAgo, decisions = [], status }: Common, rest: Pick<MockRequest, "amount" | "info">) => {
    const request = startRequest(store, { id, requesterId: by, org_node_id: findPerson(store, by)!.org_node_id, submittedAt: at(hoursAgo), ...rest });
    for (const { hoursAgo: actedAgo, action = "approve", comment = null, by: deputyId } of decisions) {
      decide(store, request, { action, comment, actorId: deputyId ?? currentStep(request)!.personId!, at: at(actedAgo) });
    }
    if (status === "cancelled") cancelRequest(request);
    else if (status) request.status = status;
    return request;
  };
  const leave = (common: Common, typeId: string, start: CalendarDate, end: CalendarDate, more: { reason?: string; relief?: string; returnedOn?: CalendarDate; files?: string[] } = {}) =>
    add(common, {
      amount: null,
      info: {
        kind: "leave", typeId, start, end, reason: more.reason ?? null, reliefOfficerId: more.relief ?? null, contact: null,
        attachments: (more.files ?? []).map((name) => ({ id: `${common.id}-${name}`, name })),
        recall: null, returnedOn: more.returnedOn ?? null, returnConfirmedById: more.returnedOn ? common.by : null,
      },
    });
  type Line = [description: string, quantity: number, unitOfMeasure: string, unitNaira: number];
  type After = Partial<Pick<RequisitionInfo, "started" | "supplies" | "attachments">>;
  const requisition = (common: Common, typeId: Exclude<RequisitionTypeId, "advance">, budgetLine: string, purpose: string, lines: Line[], after: After = {}) => {
    const rows = lines.map(([description, quantity, unitOfMeasure, cost], index) => ({ id: `${common.id}-${index + 1}`, itemId: null, description, quantity, unitOfMeasure, unitCost: naira(cost) }));
    return add(common, {
      amount: rows.reduce((total, row) => total + Math.round(row.quantity * row.unitCost), 0),
      info: { kind: "requisition", typeId, budgetLine, purpose, neededBy: day(3, 5), lines: rows, attachments: [], started: null, supplies: [], advance: null, ...after },
    });
  };
  /** Days ago that each step of an advance happened. Negative days are still to come. */
  type AdvanceDays = { due: number; released?: number; spent?: { ago: number; naira: number; accepted?: number } };
  const advance = (common: Common, purpose: string, amount: number, { due, released, spent }: AdvanceDays) => {
    const finance = (daysAgo: number) => ({ byId: "demo-finance", at: at(daysAgo * 24) });
    const steps: MockAdvance = {
      retireBy: addDays(today, -due),
      released: released === undefined ? null : { ...finance(released), on: addDays(today, -released), reference: null },
      retirement: spent ? { receipts: [{ id: `${common.id}-R1`, date: addDays(today, -spent.ago), description: purpose.replace(/\.$/, ""), amount: naira(spent.naira) }], note: null, attachments: [{ id: `${common.id}-F1`, name: "sample-receipts.pdf" }], submittedAt: at(spent.ago * 24 - 1) } : null,
      returned: null,
      accepted: spent?.accepted === undefined ? null : finance(spent.accepted),
    };
    return add(common, {
      amount: naira(amount),
      info: { kind: "requisition", typeId: "advance", budgetLine: "Petty cash", purpose, neededBy: addDays(today, -(released ?? 0)), lines: [], attachments: [], started: null, supplies: [], advance: steps },
    });
  };
  type Stay = Pick<VoucherRequest, "checkIn" | "checkOut"> & Partial<Omit<VoucherRequest, "guests" | "payer">>;
  /** Days ago that the guest came and left, and what else was charged. */
  type Used = { arrived: number; left?: number; roomNumbers?: string; charges?: [section: MockCharge["section"], description: string, amountNaira: number, paidByGuest?: true][]; settled?: { ago: number; reference: string } };
  const voucher = (common: Common, guests: string[], stay: Stay, payer: VoucherRequest["payer"] = "department", used?: Used) => {
    const request = add(common, priceRequest(store, { org_node_id: findPerson(store, common.by)!.org_node_id, guests, rooms: [], halls: [], meals: [], kitchen: [], other: [], payer, ...stay })) as MockVoucher;
    if (!used) return request;
    const desk = (daysAgo: number) => ({ byId: "demo-guest-house-manager", at: at(daysAgo * 24) });
    const { info } = request;
    info.checkedIn = { ...desk(used.arrived), on: addDays(today, -used.arrived), roomNumbers: used.roomNumbers ?? null };
    info.charges = [
      ...roomCharges(store, request, desk(used.arrived)),
      ...(used.charges ?? []).map<MockCharge>(([section, description, amount, paidByGuest = false], index) => ({
        ...desk(Math.max(used.left ?? 0, used.arrived - 1)), id: `${common.id}-X${index + 1}`, section, description, working: section === "E" ? "Estimate" : null, amount: naira(amount), paidByGuest, room: null, removed: null,
      })),
    ];
    if (used.left !== undefined) info.checkedOut = { ...desk(used.left), on: addDays(today, -used.left) };
    if (used.settled) {
      const amount = info.charges.reduce((sum, charge) => sum + (charge.paidByGuest ? 0 : charge.amount), 0);
      info.settlement = { byId: "demo-finance", at: at(used.settled.ago * 24), on: addDays(today, -used.settled.ago), amount, reference: used.settled.reference };
    }
    return request;
  };
  /** Returned because the rooms were full, then changed and sent again. */
  const sentAgain = (request: MockRequest, hoursAgo: number) => {
    sendAgain(store, request, request, at(hoursAgo));
    return request;
  };
  const from = (days: number) => addDays(today, days);
  const approvedBy = (...hours: number[]): Decision[] => hours.map((hoursAgo) => ({ hoursAgo }));
  const CENTRAL = "central";

  return [
    // Approved leave: some of it is this week, some clashes with the requests below.
    leave({ id: "LV-0011", by: "supervisor-sm-stockroom", hoursAgo: 500, decisions: approvedBy(470, 440) }, "annual", day(0, 1), day(0, 5)),
    leave({ id: "LV-0012", by: "staff-rs-service-1", hoursAgo: 480, decisions: approvedBy(460, 430, 400) }, "annual", day(0, 2), day(1, 3), { relief: "staff-rs-service-2" }),
    leave({ id: "LV-0013", by: "staff-gh-housekeeping-2", hoursAgo: 450, decisions: approvedBy(420, 400, 390) }, "study", day(-1, 4), day(0, 5), { relief: "supervisor-gh-housekeeping" }),
    leave({ id: "LV-0014", by: "staff-sm-sales-floor-2", hoursAgo: 400, decisions: approvedBy(380, 350, 330) }, "annual", day(3, 1), day(3, 5)),
    leave({ id: "LV-0015", by: "demo-staff", hoursAgo: 1500, decisions: approvedBy(1480, 1450, 1440) }, "casual", day(-7, 2), day(-7, 3), { returnedOn: day(-7, 4) }),
    leave({ id: "LV-0016", by: "staff-sm-checkout-1", hoursAgo: 700, decisions: [{ hoursAgo: 690, action: "decline", comment: "Stock-taking is that week. Please choose other dates." }] }, "annual", day(-2, 1), day(-2, 5)),
    // Nobody has confirmed this return, so it shows as late.
    leave({ id: "LV-0010", by: "staff-sm-stockroom-2", hoursAgo: 900, decisions: approvedBy(880, 860, 840) }, "annual", day(-3, 1), day(-2, 2)),
    leave({ id: "LV-0009", by: "staff-bk-books-1", hoursAgo: 800, decisions: approvedBy(799, 798, 797) }, "sick", day(-4, 1), day(-4, 4), { returnedOn: day(-4, 5), files: ["sample-certificate.pdf"] }),
    leave({ id: "LV-0008", by: "demo-staff", hoursAgo: 2300, decisions: [{ hoursAgo: 2290, action: "decline", comment: "Two people are already away then." }] }, "annual", day(-11, 1), day(-11, 2)),
    leave({ id: "LV-0007", by: "demo-staff", hoursAgo: 2600, status: "cancelled" }, "casual", day(-14, 1), day(-14, 1)),
    leave({ id: "LV-0018", by: "demo-staff", hoursAgo: 100, decisions: [{ hoursAgo: 80, action: "return", comment: "Please say who can cover the till." }] }, "casual", day(9, 1), day(9, 1)),
    // Waiting.
    leave({ id: "LV-0021", by: "staff-sm-sales-floor-2", hoursAgo: 61 }, "casual", day(1, 5), day(1, 5), { reason: "Family event." }),
    leave({ id: "LV-0022", by: "demo-staff", hoursAgo: 20 }, "annual", day(2, 1), day(3, 5), { reason: "Travelling to see family." }),
    leave({ id: "LV-0023", by: "staff-sm-checkout-1", hoursAgo: 70, decisions: [{ hoursAgo: 52, comment: "Cover is arranged." }] }, "annual", day(4, 1), day(4, 5)),
    leave({ id: "LV-0024", by: "staff-gh-front-desk-1", hoursAgo: 9 }, "casual", day(1, 3), day(1, 4), { relief: "staff-gh-front-desk-2" }),
    leave({ id: "LV-0025", by: "supervisor-rs-kitchen", hoursAgo: 90, decisions: approvedBy(30) }, "annual", day(5, 1), day(6, 5), { relief: "staff-rs-kitchen-1" }),
    leave({ id: "LV-0026", by: "supervisor-bk-books", hoursAgo: 40, decisions: approvedBy(14) }, "compassionate", day(1, 1), day(1, 3)),
    leave({ id: "LV-0027", by: "demo-auditor", hoursAgo: 33 }, "annual", day(4, 1), day(5, 5)),

    // Finished or under way.
    advance({ id: "RQ-0018", by: "supervisor-bk-books", hoursAgo: 1300, decisions: approvedBy(1290, 1270) }, "Transport for book deliveries.", 30_000, { due: 40, released: 52, spent: { ago: 43, naira: 27_500, accepted: 41 } }),
    advance({ id: "RQ-0019", by: "demo-supervisor", hoursAgo: 900, decisions: approvedBy(890, 870) }, "Refreshments for the customer day.", 40_000, { due: 9, released: 35 }),
    advance({ id: "RQ-0020", by: "supervisor-rs-kitchen", hoursAgo: 700, decisions: approvedBy(690, 670) }, "Fresh vegetables from the market.", 60_000, { due: -3, released: 26, spent: { ago: 2, naira: 63_400 } }),
    advance({ id: "RQ-0021", by: "supervisor-wt-bottling", hoursAgo: 260, decisions: approvedBy(250, 230) }, "Fuel for the delivery van.", 50_000, { due: -12, released: 8 }),
    advance({ id: "RQ-0022", by: "supervisor-gh-front-desk", hoursAgo: 90, decisions: approvedBy(80, 60) }, "Taxis for late guests.", 25_000, { due: -21 }),
    requisition({ id: "RQ-0023", by: "staff-bk-books-1", hoursAgo: 800, decisions: approvedBy(780, 730) }, "store", "Shop supplies", "Paper for the shop printer.", [["A4 paper, 500 sheets", 6, "ream", 6_500]], {
      supplies: [{ id: "RQ-0023-S1", date: addDays(today, -28), note: null, byId: "demo-store", at: at(28 * 24), lines: [{ lineId: "RQ-0023-1", quantity: 6 }] }],
    }),
    requisition({ id: "RQ-0024", by: "supervisor-gh-housekeeping", hoursAgo: 520, decisions: approvedBy(500, 470) }, "purchase", "Room supplies", "Replace worn towels.", [["Bath towels", 30, "piece", 2_500], ["Hand soap, 500 ml", 24, "bottle", 650]], {
      started: { byId: "demo-guest-house-manager", at: at(460) },
      supplies: [{ id: "RQ-0024-S1", date: addDays(today, -12), note: "The rest comes next month.", byId: "demo-guest-house-manager", at: at(12 * 24), lines: [{ lineId: "RQ-0024-1", quantity: 25 }, { lineId: "RQ-0024-2", quantity: 24 }] }],
    }),
    requisition({ id: "RQ-0025", by: "staff-rs-bakery-1", hoursAgo: 340, decisions: approvedBy(320, 300) }, "service", "Repairs", "The bakery oven door does not close.", [["Oven repair", 1, "visit", 45_000]], { started: { byId: "manager-restaurants", at: at(290) } }),

    requisition({ id: "RQ-0026", by: "supervisor-sm-stockroom", hoursAgo: 300, decisions: [{ hoursAgo: 280, by: "demo-supervisor" }, { hoursAgo: 260 }] }, "store", "Shop supplies", "Labels for the new shelves.", [["Shelf labels", 20, "pack", 1_500]]),
    requisition({ id: "RQ-0027", by: "demo-staff", hoursAgo: 200, decisions: [{ hoursAgo: 190, action: "decline", comment: "We already have these in the stockroom." }] }, "store", "Shop supplies", "Baskets for customers.", [["Shopping basket", 10, "piece", 4_000]]),
    requisition({ id: "RQ-0028", by: "demo-staff", hoursAgo: 75, decisions: [{ hoursAgo: 26, action: "return", comment: "Please add the size of the bulbs." }] }, "purchase", "Repairs", "Replace lights on the sales floor.", [["Light bulb", 12, "piece", 2_500]]),
    requisition({ id: "RQ-0029", by: "staff-sm-stockroom-1", hoursAgo: 5 }, "store", "Shop supplies", "Packing materials for the month.", [["Packing tape", 24, "roll", 1_200], ["Carton, medium", 100, "piece", 450]]),
    requisition({ id: "RQ-0030", by: "supervisor-sm-checkout", hoursAgo: 28 }, "service", "Repairs", "The till printers fail several times a day.", [["Till printer service", 4, "visit", 35_000], ["Replacement print head", 2, "piece", 85_000]]),
    requisition({ id: "RQ-0031", by: "supervisor-rs-kitchen", hoursAgo: 80, decisions: approvedBy(55) }, "purchase", "Kitchen equipment", "Replace the damaged worktop.", [["Steel worktop, 2 metres", 1, "piece", 95_000]]),
    requisition({ id: "RQ-0032", by: "demo-unit-manager", hoursAgo: 12 }, "purchase", "Shop supplies", "Signs for the new entrance.", [["Outdoor sign", 1, "piece", 180_000]]),
    requisition({ id: "RQ-0033", by: "supervisor-bl-production", hoursAgo: 120, decisions: approvedBy(100, 70, 44) }, "purchase", "Raw materials", "Cement and sand for the yearly supply contract.", [["Cement, 50 kg bag", 90_000, "bag", 9_800], ["Sharp sand, 20-tonne load", 451, "load", 234_266.79]]),
    requisition({ id: "RQ-0034", by: "supervisor-bl-dispatch", hoursAgo: 40, decisions: approvedBy(18) }, "purchase", "Raw materials", "Granite dust for the next two weeks.", [["Granite dust, 20-tonne load", 2, "load", 310_000]]),

    voucher({ id: "GV-0036", by: "demo-requester", hoursAgo: 1700, decisions: approvedBy(1690, 1680, 1660, 1650, 1640) }, ["Sample Guest Twelve"], { checkIn: from(-62), checkOut: from(-59), rooms: [{ itemId: "junior-deluxe", count: 1 }], other: [{ itemId: "laundry", count: null, amount: naira(6_000) }] }, CENTRAL, {
      arrived: 62, left: 59, roomNumbers: "4", charges: [["E", "Laundry", 4_500]], settled: { ago: 40, reference: "SAMPLE-0036" },
    }),
    voucher({ id: "GV-0037", by: "demo-requester", hoursAgo: 1500, status: "cancelled" }, ["Sample Guest Thirteen"], { checkIn: from(-50), checkOut: from(-48), rooms: [{ itemId: "single-room", count: 1 }] }),
    voucher({ id: "GV-0038", by: "demo-requester", hoursAgo: 1100, decisions: approvedBy(1090, 1080, 1060, 1050, 1040) }, ["Sample Guest Fourteen"], { checkIn: from(-30), checkOut: from(-28), rooms: [{ itemId: "twin-room", count: 1 }] }),
    voucher({ id: "GV-0043", by: "demo-requester", hoursAgo: 900, decisions: approvedBy(890, 880, 860, 850, 840) }, ["Sample Guest One"], { checkIn: from(-33), checkOut: from(-31), rooms: [{ itemId: "single-room", count: 1 }] }, "department", { arrived: 33, left: 31, settled: { ago: 20, reference: "SAMPLE-0043" } }),
    voucher({ id: "GV-0044", by: "demo-requester", hoursAgo: 620, decisions: approvedBy(610, 600, 590, 580, 570) }, ["Sample Guest Two"], { checkIn: from(-20), checkOut: from(-17), rooms: [{ itemId: "junior-deluxe", count: 2 }], other: [{ itemId: "transport", count: null, amount: naira(20_000) }] }, CENTRAL, {
      arrived: 20, left: 17, roomNumbers: "7 and 8", charges: [["E", "Transport", 14_000]],
    }),
    voucher({ id: "GV-0045", by: "demo-requester", hoursAgo: 420, decisions: approvedBy(410, 400, 390, 380, 370) }, ["Sample Guest Three", "Sample Guest Four"], { checkIn: from(-12), checkOut: from(-9), rooms: [{ itemId: "twin-room", count: 1 }], halls: [{ itemId: "conference-room-2", start: from(-11), end: from(-11) }] }, "department", {
      arrived: 12, left: 9, charges: [["B", "Conference room 2", 72_000], ["E", "Laundry", 3_500, true]],
    }),
    // ₦5,000 is left on this one: the guide's example of a charge that is refused.
    voucher({ id: "GV-0040", by: "demo-requester", hoursAgo: 300, decisions: approvedBy(290, 280, 270, 260, 250) }, ["Sample Guest Fifteen"], { checkIn: from(-2), checkOut: from(1), rooms: [{ itemId: "single-room", count: 1 }], other: [{ itemId: "laundry", count: null, amount: naira(10_000) }] }, "department", { arrived: 2, roomNumbers: "3", charges: [["E", "Laundry", 5_000]] }),
    voucher({ id: "GV-0041", by: "demo-requester", hoursAgo: 290, decisions: approvedBy(280, 270, 260, 250, 240) }, ["Sample Guest Sixteen", "Sample Guest Seventeen"], { checkIn: from(-3), checkOut: from(0), rooms: [{ itemId: "senior-deluxe", count: 2 }], other: [{ itemId: "transport", count: null, amount: naira(30_000) }] }, CENTRAL, { arrived: 3, roomNumbers: "11 and 12", charges: [["E", "Transport", 12_000]] }),
    voucher({ id: "GV-0042", by: "demo-requester", hoursAgo: 280, decisions: approvedBy(270, 260, 250, 240, 230) }, ["Sample Guest Eighteen"], { checkIn: from(0), checkOut: from(3), rooms: [{ itemId: "executive-suite", count: 1 }], halls: [{ itemId: "conference-room-1", start: from(1), end: from(1) }], other: [{ itemId: "laundry", count: null, amount: naira(8_000) }] }, CENTRAL),
    voucher({ id: "GV-0046", by: "demo-requester", hoursAgo: 230, decisions: [{ hoursAgo: 220 }, { hoursAgo: 210, action: "decline", comment: "This visit was cancelled." }] }, ["Sample Guest Five"], { checkIn: day(0, 1), checkOut: day(0, 2), rooms: [{ itemId: "single-room", count: 1 }] }),
    voucher({ id: "GV-0047", by: "demo-requester", hoursAgo: 130, decisions: [{ hoursAgo: 120 }, { hoursAgo: 110 }, { hoursAgo: 90, action: "return", comment: "Please name the payer as the central account." }] }, ["Sample Guest Six"], { checkIn: day(2, 1), checkOut: day(2, 4), rooms: [{ itemId: "senior-deluxe", count: 1 }] }),
    voucher({ id: "GV-0048", by: "demo-requester", hoursAgo: 125, decisions: approvedBy(118, 100, 80, 60, 40) }, ["Sample Guest Nineteen"], { checkIn: from(4), checkOut: from(6), rooms: [{ itemId: "junior-deluxe", count: 1 }] }),
    sentAgain(voucher({ id: "GV-0049", by: "demo-requester", hoursAgo: 105, decisions: [{ hoursAgo: 96, action: "return", comment: "The king deluxe is taken on those dates. Please choose another room." }] }, ["Sample Guest Twenty"], { checkIn: day(4, 2), checkOut: day(4, 4), rooms: [{ itemId: "senior-deluxe", count: 1 }] }), 3),
    voucher({ id: "GV-0050", by: "demo-requester", hoursAgo: 100, decisions: approvedBy(95, 90, 60, 31) }, ["Sample Guest Seven"], { checkIn: day(3, 1), checkOut: day(3, 3), rooms: [{ itemId: "imperial-suite", count: 1 }] }, CENTRAL),
    voucher({ id: "GV-0051", by: "demo-requester", hoursAgo: 72, decisions: approvedBy(65, 50, 22) }, ["Sample Guest Eight"], { checkIn: day(4, 1), checkOut: day(4, 5), rooms: [{ itemId: "king-deluxe", count: 1 }], other: [{ itemId: "transport", count: null, amount: naira(40_000) }] }, CENTRAL),
    voucher({ id: "GV-0052", by: "demo-requester", hoursAgo: 46, decisions: approvedBy(40, 16) }, ["Sample Guest Nine", "Sample Guest Ten"], { checkIn: day(5, 1), checkOut: day(5, 4), rooms: [{ itemId: "senior-deluxe", count: 2 }], halls: [{ itemId: "conference-room-1", start: day(5, 2), end: day(5, 2) }], other: [{ itemId: "laundry", count: null, amount: naira(10_000) }, { itemId: "transport", count: null, amount: naira(25_000) }] }),
    voucher({ id: "GV-0053", by: "demo-requester", hoursAgo: 12, decisions: approvedBy(7) }, ["Sample Guest Eleven"], { checkIn: day(6, 1), checkOut: day(6, 2), rooms: [{ itemId: "executive-suite", count: 1 }] }),
  ];
}
