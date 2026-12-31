// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalDetail, RequisitionDecisionInfo, RequisitionFormInfo, SpendingLimit } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { handleMockRequest } from "@/lib/mock/router";
import { getStore, resetStore } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";

async function call(as: string, path: string, method = "GET", body?: unknown) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const response = await handleMockRequest(
    new Request(url, { method, headers: { Cookie: `${SESSION_COOKIE}=${as}` }, body: body === undefined ? undefined : JSON.stringify(body) }),
    url.pathname.replace("/api/v1/", "").split("/"),
  );
  const raw = await response.text();
  return { status: response.status, json: raw ? JSON.parse(raw) : null };
}
type Detail = ApprovalDetail & { info: RequisitionDecisionInfo };
const naira = (amount: number) => amount * 100;
const today = todayInLagos();
const line = (quantity: number, cost: number, more: object = {}) => ({ id: "a", itemId: null, description: "Shelf brackets", quantity, unitOfMeasure: "piece", unitCost: naira(cost), ...more });
const purchase = (more: object = {}) => ({ typeId: "purchase", budgetLine: "Shop supplies", neededBy: addDays(today, 10), purpose: "New shelves.", lines: [line(10, 2_000)], amount: null, retireBy: null, attachments: [], ...more });
const cash = (more: object = {}) => ({ typeId: "advance", budgetLine: "Petty cash", neededBy: today, purpose: "Fuel.", lines: [], amount: naira(20_000), retireBy: addDays(today, 7), attachments: [], ...more });
const send = (as: string, body: object) => call(as, "/requisitions", "POST", body);
const read = async (as: string, id: string) => (await call(as, `/approvals/${id}`)).json.data as Detail;
async function decide(as: string, id: string, action = "approve", comment = "") {
  const stepId = getStore().requests.find((request) => request.id === id)!.steps.find((step) => step.state === "current")!.id;
  return call(as, `/approvals/${id}/decision`, "POST", { stepId, action, comment });
}
const budget = async (as: string, name: string) => ((await call(as, "/requisitions/form")).json.data as RequisitionFormInfo).budgets.find((item) => item.budgetLine === name)!;
const waitingRoles = (detail: Detail) => detail.steps.filter((step) => step.state === "current" || step.state === "waiting").map((step) => step.role);

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("requisitions", () => {
  it("takes the money from the limit when the last approver signs, and gives it back on cancel", async () => {
    const before = await budget("demo-staff", "Shop supplies");
    const { status, json } = await send("demo-staff", purchase());
    expect(status).toBe(201);
    expect(json.data).toMatchObject({ id: "RQ-0035", amount: naira(20_000), status: "awaiting_approval" });
    expect(await budget("demo-staff", "Shop supplies")).toMatchObject({ remaining: before.remaining, pending: before.pending + naira(20_000) });
    await decide("demo-unit-manager", "RQ-0035");
    await decide("demo-finance", "RQ-0035");
    expect(await budget("demo-staff", "Shop supplies")).toMatchObject({ remaining: before.remaining - naira(20_000), pending: before.pending });
    expect((await call("demo-staff", "/requisitions/RQ-0035/cancel", "POST")).json.data.status).toBe("cancelled");
    expect((await budget("demo-staff", "Shop supplies")).remaining).toBe(before.remaining);
  });
  it("refuses a request over the limit, by the amount it is over", async () => {
    const { remaining } = await budget("demo-staff", "Shop supplies");
    const over = await send("demo-staff", purchase({ lines: [{ ...line(1, 0), unitCost: remaining + naira(5_000) }] }));
    expect(over.status).toBe(422);
    expect(over.json.errors.budgetLine[0]).toMatch(/^This is ₦5,000 over the limit for Shop supplies/);
    expect((await send("demo-staff", purchase({ lines: [{ ...line(1, 0), unitCost: remaining }] }))).status).toBe(201);
  });
  it("lets two requests ask, but only one spend the same money", async () => {
    const { remaining } = await budget("demo-staff", "Repairs");
    const most = purchase({ budgetLine: "Repairs", lines: [{ ...line(1, 0), unitCost: remaining - naira(1_000) }] });
    for (const id of ["RQ-0035", "RQ-0036"]) {
      expect((await send("demo-staff", most)).status).toBe(201);
      for (const as of ["demo-unit-manager", "demo-finance"]) expect((await decide(as, id)).status).toBe(200);
    }
    expect((await decide("demo-md", "RQ-0035")).status).toBe(200);
    const second = await decide("demo-md", "RQ-0036");
    expect(second.status).toBe(422);
    expect(second.json.message).toMatch(/over the limit for Repairs/);
    expect((await decide("demo-md", "RQ-0036", "return", "Reduce it.")).status).toBe(200);
  });
  it("sends raw materials through Central Store, whatever the budget line", async () => {
    const as = "supervisor-bl-production";
    // Only people on the demo sign-in page can sign in.
    getStore().people.find((person) => person.id === as)!.demoRole = "Test";
    const byItem = await send(as, purchase({ budgetLine: "Repairs", lines: [line(1, 9_800, { itemId: "cement-50kg", description: "Cement, 50 kg bag", unitOfMeasure: "bag" })] }));
    expect(waitingRoles(byItem.json.data)).toEqual(["Unit Manager", "Central Store", "Group Finance"]);
    const byLine = await send(as, purchase({ budgetLine: "Raw materials", lines: [line(1, 1_000_001)] }));
    expect(waitingRoles(byLine.json.data)).toEqual(["Unit Manager", "Central Store", "Group Finance", "Group MD"]);
    expect(waitingRoles((await send(as, purchase({ budgetLine: "Repairs" }))).json.data)).toEqual(["Unit Manager", "Group Finance"]);
  });
  it("can be returned, changed to a larger amount, and sent through the longer chain", async () => {
    await send("demo-staff", purchase());
    await decide("demo-unit-manager", "RQ-0035", "return", "Ask for more.");
    expect((await call("demo-supervisor", "/requisitions/RQ-0035", "PUT", purchase())).status).toBe(403);
    expect((await call("demo-staff", "/requisitions/RQ-0035", "PUT", cash())).status).toBe(422);
    const { json } = await call("demo-staff", "/requisitions/RQ-0035", "PUT", purchase({ lines: [line(60, 2_000)] }));
    expect(json.data).toMatchObject({ amount: naira(120_000), status: "awaiting_approval" });
    expect(waitingRoles(json.data)).toEqual(["Unit Manager", "Group Finance", "Group MD"]);
    expect(json.data.earlierSteps).toHaveLength(1);
  });
  it("checks every field and refuses dates in the past", async () => {
    const { json } = await send("demo-staff", purchase({ budgetLine: "", neededBy: addDays(today, -1), purpose: " ", lines: [line(0, 0, { description: "", unitOfMeasure: "" })] }));
    expect(Object.keys(json.errors).sort()).toEqual(["budgetLine", "lines.0.item", "lines.0.quantity", "lines.0.unitCost", "lines.0.unitOfMeasure", "neededBy", "purpose"]);
    expect((await send("demo-dean", purchase())).status).toBe(403);
  });
});

describe("fulfilment", () => {
  async function approved() {
    await send("demo-staff", purchase());
    await decide("demo-unit-manager", "RQ-0035");
    await decide("demo-finance", "RQ-0035");
  }
  const supply = (as: string, quantity: number, more: object = {}) => call(as, "/requisitions/RQ-0035/supplies", "POST", { date: today, note: "", lines: [{ lineId: "a", quantity }], ...more });

  it("moves from approved to fulfilled as items arrive", async () => {
    await approved();
    expect((await call("demo-unit-manager", "/requisitions/RQ-0035/start", "POST")).json.data.status).toBe("being_fulfilled");
    expect((await supply("demo-unit-manager", 4)).json.data).toMatchObject({ status: "partly_fulfilled", info: { lines: [{ supplied: 4 }] } });
    expect((await supply("demo-store", 7)).json.errors["lines.0.quantity"][0]).toBe("Only 6 left to supply.");
    expect((await supply("demo-store", 6)).json.data.status).toBe("fulfilled");
    expect((await supply("demo-store", 1)).status).toBe(403);
  });
  it("refuses the person who asked, future dates and dates before the approval", async () => {
    await approved();
    expect((await supply("demo-staff", 1)).status).toBe(403);
    expect((await supply("demo-supervisor", 1)).status).toBe(403);
    expect((await supply("demo-store", 1, { date: addDays(today, 1) })).json.errors.date[0]).toMatch(/in the future/);
    expect((await supply("demo-store", 1, { date: addDays(today, -1) })).json.errors.date[0]).toMatch(/too early/);
    expect((await supply("demo-store", 0)).status).toBe(422);
    // The Unit Manager cannot record what they asked for themselves.
    await send("demo-unit-manager", purchase());
    await decide("demo-finance", "RQ-0036");
    expect((await read("demo-unit-manager", "RQ-0036")).info.actions).toEqual(["cancel"]);
    expect((await read("demo-store", "RQ-0036")).info.actions).toEqual(["start", "fulfil"]);
  });
});

describe("cash advances", () => {
  const receipt = (amount: number, more: object = {}) => ({ id: "r1", date: today, description: "Fuel", amount: naira(amount), ...more });
  const file = { id: "f1", name: "receipt.jpg" };
  const retire = (as: string, id: string, receipts: object[], more: object = {}) => call(as, `/requisitions/${id}/retirement`, "POST", { receipts, note: "", attachments: [file], nothingSpent: false, ...more });

  it("is released, retired, returned and accepted, and then counts what was spent", async () => {
    const before = await budget("demo-staff", "Petty cash");
    await send("demo-staff", cash());
    await decide("demo-unit-manager", "RQ-0035");
    await decide("demo-finance", "RQ-0035");
    expect((await call("demo-unit-manager", "/requisitions/RQ-0035/release", "POST", { on: today })).status).toBe(403);
    expect((await call("demo-finance", "/requisitions/RQ-0035/release", "POST", { on: today, reference: "TR-1" })).json.data.status).toBe("released");
    expect((await retire("demo-staff", "RQ-0035", [receipt(15_000)], { attachments: [] })).json.errors.attachments).toBeDefined();
    expect((await retire("demo-staff", "RQ-0035", [receipt(15_000, { date: addDays(today, 1) })])).json.errors["receipts.0.date"][0]).toMatch(/in the future/);
    expect((await retire("demo-staff", "RQ-0035", [receipt(15_000)])).json.data.status).toBe("retirement_submitted");
    const review = (body: object) => call("demo-finance", "/requisitions/RQ-0035/retirement/decision", "POST", body);
    expect((await review({ action: "return", comment: "" })).status).toBe(422);
    expect((await review({ action: "return", comment: "One receipt is missing." })).json.data.status).toBe("released");
    expect((await retire("demo-staff", "RQ-0035", [receipt(15_000), receipt(2_000, { id: "r2" })])).json.data.info.advance.returned).toBeNull();
    expect((await review({ action: "accept", comment: "" })).json.data.status).toBe("retired");
    expect((await budget("demo-staff", "Petty cash")).remaining).toBe(before.remaining - naira(17_000));
  });
  it("blocks another advance while one is overdue, but nothing else", async () => {
    const info = (await call("demo-supervisor", "/requisitions/form")).json.data as RequisitionFormInfo;
    expect(info.overdueAdvance).toMatchObject({ id: "RQ-0019" });
    expect((await send("demo-supervisor", cash())).json.errors.form[0]).toMatch(/^Cash advance RQ-0019 was due on/);
    expect((await send("demo-supervisor", purchase())).status).toBe(201);
    expect((await retire("demo-supervisor", "RQ-0019", [], { nothingSpent: true, attachments: [] })).status).toBe(200);
    expect((await send("demo-supervisor", cash())).status).toBe(201);
  });
  it("shows each person their own lists", async () => {
    const finance = (await call("demo-finance", "/requisitions/advances?tab=review")).json;
    expect(finance.meta.counts).toEqual({ mine: 0, release: 1, review: 1, overdue: 1, unretired: 3, all: 5 });
    expect(finance.data[0].id).toBe("RQ-0020");
    expect((await call("demo-staff", "/requisitions/advances")).json.meta.counts).toEqual({ mine: 0, release: 0, review: 0, overdue: 0, unretired: 0, all: 0 });
    expect((await call("demo-dean", "/requisitions/advances")).status).toBe(403);
  });
});

describe("lists, reports and limits", () => {
  it("keeps each person inside their scope", async () => {
    const units = async (as: string, scope: string) => [...new Set((await call(as, `/requisitions?scope=${scope}&perPage=100`)).json.data.map((item: Detail) => item.unit!.id))].sort();
    expect(await units("demo-unit-manager", "all")).toEqual(["supermarket"]);
    expect((await units("demo-finance", "all")).length).toBeGreaterThan(4);
    expect((await call("demo-staff", "/requisitions?scope=unit")).status).toBe(403);
    expect((await call("demo-staff", "/requisitions/reports/spend")).status).toBe(403);
    expect((await call("demo-staff", "/spending-limits")).status).toBe(403);
    expect((await call("demo-auditor", "/spending-limits")).status).toBe(200);
  });
  it("adds up to the same money in the spend report and the limits", async () => {
    const spend = (await call("demo-finance", "/requisitions/reports/spend?perPage=100")).json.data as { amount: number }[];
    const approved = getStore().requests.filter((request) => request.module === "requisition" && request.status === "approved");
    // RQ-0018 was retired for 2,500 less than its advance.
    expect(spend.reduce((sum, row) => sum + row.amount, 0)).toBe(approved.reduce((sum, request) => sum + request.amount!, 0) - naira(2_500));
  });
  it("lets only Finance change a limit, never below what is used", async () => {
    const limits = (await call("demo-finance", "/spending-limits?orgNodeId=supermarket")).json.data as SpendingLimit[];
    const { id, used } = limits.find((limit) => limit.budgetLine === "Shop supplies")!;
    const change = (as: string, amount: number) => call(as, `/spending-limits/${id}`, "PATCH", { amount, reason: "New quarter." });
    expect((await change("demo-md", used)).status).toBe(403);
    expect((await change("demo-finance", used - 1)).json.errors.amount[0]).toMatch(/already used/);
    expect((await change("demo-finance", used)).json.data).toMatchObject({ remaining: 0, sample: false, history: [{ reason: "New quarter." }] });
    const add = (body: object) => call("demo-finance", "/spending-limits", "POST", { org_node_id: "supermarket", amount: naira(1), reason: "New.", ...body });
    expect((await add({ budgetLine: "shop supplies" })).json.errors.budgetLine[0]).toMatch(/already has a limit/);
    expect((await add({ budgetLine: "Training" })).status).toBe(201);
    expect((await budget("demo-staff", "Training")).remaining).toBe(naira(1));
  });
});
