// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalDetail, VoucherDecisionInfo, VoucherItem, VoucherRequest } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { handleMockRequest } from "@/lib/mock/router";
import { getStore, resetStore } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";
import { changeNeeds, checkVoucher, nightsToCharge, readCode, toValues } from "@/modules/vouchers/rules";

async function call(as: string | null, path: string, method = "GET", body?: unknown) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const response = await handleMockRequest(
    new Request(url, { method, headers: as ? { Cookie: `${SESSION_COOKIE}=${as}` } : {}, body: body === undefined ? undefined : JSON.stringify(body) }),
    url.pathname.replace("/api/v1/", "").split("/"),
  );
  const raw = await response.text();
  return { status: response.status, json: raw ? JSON.parse(raw) : null };
}
type Detail = ApprovalDetail & { info: VoucherDecisionInfo };
const naira = (amount: number) => amount * 100;
const today = todayInLagos();
const DESK = "demo-guest-house-manager";
const SIGNATORIES = ["demo-hod", "demo-dean", "demo-director", "demo-president"];
const stay = (more: Partial<VoucherRequest> = {}): VoucherRequest => ({
  org_node_id: "sample-dept-a", guests: ["Test Guest"], checkIn: today, checkOut: addDays(today, 3), rooms: [{ itemId: "senior-deluxe", count: 2 }],
  halls: [{ itemId: "conference-room-1", start: addDays(today, 1), end: addDays(today, 1) }], meals: [], kitchen: [],
  other: [{ itemId: "laundry", count: null, amount: naira(10_000) }, { itemId: "transport", count: null, amount: naira(25_000) }], payer: "department", ...more,
});
const send = (body: object) => call("demo-requester", "/vouchers", "POST", body);
const read = async (as: string, id: string) => (await call(as, `/approvals/${id}`)).json.data as Detail;
async function decide(as: string, id: string, action = "approve", comment = "") {
  const stepId = getStore().requests.find((request) => request.id === id)!.steps.find((step) => step.state === "current")!.id;
  return call(as, `/approvals/${id}/decision`, "POST", { stepId, action, comment });
}
async function issue(more: Partial<VoucherRequest> = {}) {
  const { json } = await send(stay(more));
  for (const as of [DESK, ...SIGNATORIES]) expect((await decide(as, json.data.id)).status, as).toBe(200);
  return json.data.id as string;
}
const charge = (id: string, body: object) => call(DESK, `/vouchers/${id}/charges`, "POST", body);
const arrive = (id: string, on = today) => call(DESK, `/vouchers/${id}/check-in`, "POST", { on });

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("asking for a voucher", () => {
  it("starts at GV-0054, costs ₦305,000, and asks the guest house before anyone signs", async () => {
    const { status, json } = await send(stay());
    expect(status).toBe(201);
    expect(json.data).toMatchObject({ id: "GV-0054", amount: naira(305_000), status: "awaiting_room_check" });
    expect(json.data.steps.map((step: { role: string }) => step.role)).toEqual(["Submitted", "Guest house", "Head of Department", "Dean", expect.stringMatching(/^Director/), expect.stringMatching(/^President/)]);
    expect((await decide("demo-hod", "GV-0054")).status).toBe(403);
    expect((await decide(DESK, "GV-0054", "decline", "No.")).status).toBe(403);
    expect((await decide(DESK, "GV-0054")).json.data.status).toBe("awaiting_signatures");
    expect((await call("demo-hod", "/notifications")).json.data[0].title).toBe("Guest voucher GV-0054 needs your approval");
    expect((await send(stay())).json.data.id).toBe("GV-0055");
  });
  it("refuses an item without a price, a past date and a missing payer", async () => {
    const { status, json } = await send(stay({ meals: [{ itemId: "lunch", count: 2, days: 1 }], checkIn: addDays(today, -1), payer: null as never }));
    expect(status).toBe(422);
    expect(Object.keys(json.errors).sort()).toEqual(["checkIn", "meals.0.itemId", "payer"]);
    expect(json.errors["meals.0.itemId"][0]).toMatch(/^Lunch has no price set/);
  });
  it("prices meals and courses once the guest house has set them", async () => {
    for (const id of ["lunch", "tea-break"]) await call(DESK, `/voucher-prices/${id}/changes`, "POST", { amount: naira(1_000), validFrom: today });
    const { json } = await send(stay({ rooms: [], halls: [], other: [], meals: [{ itemId: "lunch", count: 4, days: 2 }], kitchen: [{ itemId: "tea-break", count: 5 }] }));
    expect(json.data.amount).toBe(naira(13_000));
    expect(json.data.info.sections.map(({ lines }: { lines: { working: string }[] }) => lines[0].working)).toEqual(["₦1,000 × 4 people × 2 days", "₦1,000 × 5 items"]);
  });
  it("keeps the price of a voucher that is already sent", async () => {
    await send(stay());
    await call(DESK, "/voucher-prices/senior-deluxe/changes", "POST", { amount: naira(50_000), validFrom: today });
    expect((await read("demo-requester", "GV-0054")).amount).toBe(naira(305_000));
    await decide(DESK, "GV-0054", "return", "Please choose other dates.");
    expect((await call("demo-requester", "/vouchers/GV-0054", "PUT", stay())).json.data).toMatchObject({ amount: naira(305_000), status: "awaiting_room_check" });
    expect((await send(stay())).json.data.amount).toBe(naira(371_000));
  });
  it("only lets people raise vouchers for their own department", async () => {
    expect((await send(stay({ org_node_id: "sample-dept-b" }))).json.errors).toHaveProperty("org_node_id");
    expect((await call("demo-staff", "/vouchers", "POST", stay())).status).toBe(403);
  });
});

describe("changing an approved voucher", () => {
  it("needs every signature again for another payer, and the old paper copy stops checking out", async () => {
    const id = await issue();
    const token = (await read("demo-requester", id)).info.verifyToken!;
    expect((await call(null, `/verify/${token}`)).json.data).toEqual({ kind: "voucher", reference: id, isValid: true, reason: null, start: today, end: addDays(today, 3) });
    const { json } = await call("demo-requester", `/vouchers/${id}`, "PUT", stay({ payer: "central" }));
    expect(json.data.status).toBe("awaiting_signatures");
    expect((await call(null, `/verify/${token}`)).status).toBe(404);
    expect((await arrive(id)).status).toBe(403);
  });
  it("asks only the guest house for a cheaper room, and nobody for a guest's name", async () => {
    const id = await issue();
    const renamed = stay({ guests: ["Another Guest"] });
    expect((await call("demo-requester", `/vouchers/${id}`, "PUT", renamed)).json.data).toMatchObject({ status: "approved", info: { guests: ["Another Guest"] } });
    expect((await call("demo-requester", `/vouchers/${id}`, "PUT", { ...renamed, rooms: [{ itemId: "single-room", count: 2 }] })).json.data.status).toBe("awaiting_room_check");
    expect((await decide(DESK, id)).json.data).toMatchObject({ status: "approved", amount: naira(191_000) });
  });
  it("says why signatures are needed", () => {
    const before = { request: stay(), total: 100 };
    expect(changeNeeds(before, before)).toEqual({ signatures: false, rooms: false, reasons: [] });
    expect(changeNeeds(before, { request: stay({ payer: "central" }), total: 200 }).reasons).toEqual(["the payer changes", "the total goes up from ₦1 to ₦2"]);
  });
});

describe("the stay", () => {
  it("charges the rooms on arrival, and refuses ₦6,000 with ₦5,000 left", async () => {
    const { info } = await read(DESK, "GV-0040");
    expect(info.balance).toBe(naira(5_000));
    const refused = await charge("GV-0040", { itemId: "transport", amount: naira(6_000) });
    expect(refused.status).toBe(422);
    expect(refused.json.message).toBe("This is ₦1,000 more than the ₦5,000 left on the voucher. Ask for a top-up, or mark it as paid by the guest.");
    const paid = await charge("GV-0040", { itemId: "transport", amount: naira(6_000), paidByGuest: true });
    expect(paid.json.data.info).toMatchObject({ balance: naira(5_000) });
    expect((await charge("GV-0040", { itemId: "transport", amount: naira(5_000) })).json.data.info.balance).toBe(0);
  });
  it("adds a top-up once all four have signed, while the guest stays", async () => {
    const asked = await call(DESK, "/vouchers/GV-0040/top-ups", "POST", { amount: naira(1_000), reason: "Airport transport." });
    expect(asked.json.data).toMatchObject({ status: "checked_in", amount: naira(70_000) });
    expect(asked.json.data.info.actions).not.toContain("top_up");
    for (const as of SIGNATORIES) expect((await decide(as, "GV-0040")).json.data.status).toBe("checked_in");
    expect((await read(DESK, "GV-0040"))).toMatchObject({ amount: naira(71_000), info: { balance: naira(6_000), topUps: [{ state: "approved" }] } });
  });
  it("leaves the voucher as it was when a top-up is declined", async () => {
    await call(DESK, "/vouchers/GV-0040/top-ups", "POST", { amount: naira(1_000), reason: "Airport transport." });
    await decide("demo-hod", "GV-0040", "decline", "Not needed.");
    expect(await read(DESK, "GV-0040")).toMatchObject({ status: "checked_in", amount: naira(70_000), info: { topUps: [{ state: "declined" }] } });
    expect((await call("demo-dean", "/approvals")).json.data.map(({ id }: { id: string }) => id)).not.toContain("GV-0040");
  });
  it("gives money back when a charge is removed, but never a room", async () => {
    const { info } = await read(DESK, "GV-0040");
    const [room, laundry] = info.charges;
    const remove = (chargeId: string) => call(DESK, `/vouchers/GV-0040/charges/${chargeId}/remove`, "POST", { reason: "Typed twice." });
    expect((await remove(room.id)).status).toBe(404);
    expect((await remove(laundry.id)).json.data.info.balance).toBe(naira(10_000));
    expect((await remove(laundry.id)).status).toBe(404);
  });
  it("bills only the nights that were used, and settles for the full bill", async () => {
    // Two of three nights at ₦20,000, and ₦5,000 of laundry.
    const left = await call(DESK, "/vouchers/GV-0040/check-out", "POST", { on: today });
    expect(left.json.data).toMatchObject({ status: "awaiting_settlement", info: { charged: naira(45_000) } });
    const settle = (as: string, amount: number, on = today) => call(as, "/vouchers/GV-0040/settlement", "POST", { amount, on, reference: "TEST-1" });
    expect((await settle(DESK, naira(45_000))).status).toBe(403);
    expect((await settle("demo-finance", naira(40_000))).json.errors.amount[0]).toBe("Enter the full bill, ₦45,000.");
    expect((await settle("demo-finance", naira(45_000), addDays(today, 1))).json.errors.on[0]).toMatch(/in the future/);
    expect((await settle("demo-finance", naira(45_000))).json.data.status).toBe("settled");
    expect((await settle("demo-finance", naira(45_000))).status).toBe(403);
  });
  it("cannot start before its date or in the future, and expires when nobody came", async () => {
    expect((await arrive("GV-0048")).status).toBe(403);
    expect((await arrive("GV-0042", addDays(today, 1))).json.errors.on[0]).toMatch(/in the future/);
    expect((await arrive("GV-0042")).json.data.status).toBe("checked_in");
    expect((await read(DESK, "GV-0038")).status).toBe("expired");
  });
  it("counts at least one night, and never more than were approved", () => {
    expect([nightsToCharge(today, today, 3), nightsToCharge(today, addDays(today, 2), 3), nightsToCharge(today, addDays(today, 9), 3)]).toEqual([1, 2, 3]);
  });
});

describe("who sees what", () => {
  it("lists vouchers for the guest house, Finance, the MD and the auditor, and not for staff", async () => {
    for (const as of [DESK, "demo-finance", "demo-md", "demo-auditor", "demo-requester"]) expect((await call(as, "/vouchers")).json.meta.total, as).toBe(getStore().requests.filter(({ module }) => module === "voucher").length);
    for (const as of ["demo-staff", "demo-hod"]) expect((await call(as, "/vouchers")).status).toBe(403);
    expect((await call("demo-requester", "/vouchers/front-desk")).status).toBe(403);
    expect((await call(DESK, "/vouchers/settlement")).status).toBe(403);
  });
  it("filters by group, payer and dates", async () => {
    const ids = async (query: string) => (await call("demo-finance", `/vouchers?${query}`)).json.data.map(({ id }: VoucherItem) => id);
    expect(await ids("group=checked_in")).toEqual(["GV-0041", "GV-0040"].sort((a, b) => b.localeCompare(a)));
    expect(await ids("group=ended")).toEqual(["GV-0046", "GV-0038", "GV-0037"]);
    expect(await ids(`from=${today}&to=${today}&payer=central`)).toEqual(expect.arrayContaining(["GV-0041", "GV-0042"]));
  });
  it("says no name and no amount on the public check page, and nothing before approval", async () => {
    const token = (id: string) => getStore().requests.find((request) => request.id === id)!.verifyToken;
    expect((await call(null, `/verify/${token("GV-0053")}`)).status).toBe(404);
    expect((await call(null, "/verify/nothing")).status).toBe(404);
    const used = (await call(null, `/verify/${token("GV-0043")}`)).json.data;
    expect(used).toMatchObject({ isValid: false, reason: "It has already been used." });
    expect(Object.keys(used).sort()).toEqual(["end", "isValid", "kind", "reason", "reference", "start"]);
    expect((await call(null, `/verify/${token("LV-0015")}`)).json.data).toMatchObject({ kind: "leave", isValid: true });
  });
  it("finds a voucher by number or by its code", async () => {
    const token = getStore().requests.find(({ id }) => id === "GV-0042")!.verifyToken;
    const find = async (code: string) => (await call(DESK, "/vouchers/lookup", "POST", { code })).json;
    for (const code of ["42", "0042", "gv-0042", `https://big.example/verify/${token}`, token]) expect((await find(code)).data, code).toEqual({ id: "GV-0042" });
    expect((await find("9999")).errors.code[0]).toBe("There is no voucher GV-9999. Check the number.");
    expect(readCode("https://example.com/menu")).toBeNull();
  });
});

it("adds, renames and switches off items, which then cannot be chosen", async () => {
  const added = await call(DESK, "/voucher-prices", "POST", { section: "E", name: "Ironing", basis: "per_item", amount: naira(300) });
  expect(added.json.data).toMatchObject({ price: naira(300), active: true });
  expect((await call(DESK, "/voucher-prices", "POST", { section: "A", name: "laundry", basis: "per_item" })).json.errors).toHaveProperty("name");
  await call(DESK, `/voucher-prices/${added.json.data.id}`, "PATCH", { active: false });
  const { items } = (await call("demo-requester", "/vouchers/form")).json.data;
  expect(checkVoucher(toValues(stay({ other: [{ itemId: added.json.data.id, count: 2, amount: null }] })), { items, departments: [{ id: "sample-dept-a", name: "" }] }, today)["other.0.itemId"]).toMatch(/no longer offered/);
  expect((await call("demo-finance", `/voucher-prices/${added.json.data.id}`, "PATCH", { active: true })).status).toBe(403);
});

it("reports spend, comparisons, waiting signatures, money owed and price changes", async () => {
  const rows = async (path: string) => (await call("demo-auditor", `/vouchers/reports/${path}`)).json.data;
  expect((await rows("spend?by=department"))[0]).toMatchObject({ name: "Sample department A" });
  expect((await rows("spend?by=month"))[0].id).toMatch(/^\d{4}-\d{2}$/);
  expect((await rows("comparison")).find(({ id }: { id: string }) => id === "GV-0044")).toMatchObject({ approved: naira(188_000), actual: naira(182_000) });
  expect((await rows("waiting")).map(({ role }: { role: string }) => role)).toContain("Guest house");
  expect(await rows("owed")).toEqual([expect.objectContaining({ name: "University central account", amount: naira(182_000) }), expect.objectContaining({ name: "Sample department A", amount: naira(168_000) })]);
  expect((await rows("prices")).length).toBeGreaterThan(5);
  expect((await call("demo-hod", "/vouchers/reports/spend")).status).toBe(403);
});
