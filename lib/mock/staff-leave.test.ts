// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalDetail, LeaveBalance, LeaveDecisionInfo, StaffDetail } from "@/lib/api/types";
import { addDays, isoWeekday, todayInLagos } from "@/lib/dates";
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
const today = todayInLagos();
const monday = (weeks: number) => addDays(today, 8 - isoWeekday(today) + weeks * 7);
const values = { typeId: "annual", start: monday(15), end: addDays(monday(15), 1), reason: "", reliefOfficerId: null, contact: "", attachments: [] };
const send = (as: string, more: object = {}) => call(as, "/leave/requests", "POST", { ...values, ...more });
const annual = async (as: string): Promise<LeaveBalance> => (await call(as, "/leave/balances")).json.data.find((item: LeaveBalance) => item.typeId === "annual");
const read = async (as: string, id: string) => (await call(as, `/approvals/${id}`)).json.data as ApprovalDetail & { info: LeaveDecisionInfo };
async function approve(as: string, id: string, action = "approve", comment = "") {
  const stepId = getStore().requests.find((request) => request.id === id)!.steps.find((step) => step.state === "current")!.id;
  return call(as, `/approvals/${id}/decision`, "POST", { stepId, action, comment });
}
async function approveAll(id: string) {
  for (const as of ["demo-supervisor", "demo-unit-manager", "demo-hr"]) expect((await approve(as, id)).status).toBe(200);
}

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("leave", () => {
  it("goes to Supervisor, Unit Manager and Group HR, then leaves the balance", async () => {
    const before = await annual("demo-staff");
    const { status, json } = await send("demo-staff");
    expect(status).toBe(201);
    expect(await annual("demo-staff")).toMatchObject({ remaining: before.remaining, pending: before.pending + 2 });
    await approveAll(json.data.id);
    expect(await annual("demo-staff")).toMatchObject({ remaining: before.remaining - 2, pending: before.pending });
    expect((await read("demo-staff", json.data.id)).status).toBe("approved");
  });
  it("has the last word on the rules", async () => {
    expect((await send("demo-staff", { end: addDays(monday(16), 4) })).json.errors.typeId[0]).toMatch(/You have 3 days/);
    expect((await send("demo-staff")).status).toBe(201);
    expect((await send("demo-staff")).json.errors.start[0]).toMatch(/overlap/);
    expect((await send("demo-dean")).status).toBe(403);
  });
  it("never names a supervisor as their own supervisor", async () => {
    const { json } = await send("demo-supervisor");
    const steps = json.data.steps as { role: string; state: string; person: { id: string } | null }[];
    expect(steps.find((step) => step.role === "Supervisor")).toMatchObject({ state: "skipped", person: null });
    expect(steps.find((step) => step.state === "current")).toMatchObject({ role: "Unit Manager", person: { id: "demo-unit-manager" } });
    expect((await call("demo-hr", "/staff/demo-supervisor")).json.data.lineManager.id).toBe("demo-unit-manager");
  });
  it("can be returned, changed and sent through every step again", async () => {
    const { id } = (await send("demo-staff")).json.data;
    await approve("demo-supervisor", id);
    await approve("demo-unit-manager", id, "return", "Later, please.");
    expect((await read("demo-staff", id)).info.actions).toContain("edit");
    const body = { ...values, start: monday(20), end: monday(20) };
    expect((await call("demo-supervisor", `/leave/requests/${id}`, "PUT", body)).status).toBe(403);
    expect((await call("demo-staff", `/leave/requests/${id}`, "PUT", body)).status).toBe(200);
    const again = await read("demo-staff", id);
    expect(again.steps.find((step) => step.state === "current")?.role).toBe("Supervisor");
    expect(again.earlierSteps.length).toBeGreaterThan(0);
  });
  it("gives the days back when it is cancelled, and only its owner can cancel", async () => {
    const before = await annual("demo-staff");
    const { id } = (await send("demo-staff")).json.data;
    await approveAll(id);
    expect((await call("demo-hr", `/leave/requests/${id}/cancel`, "POST")).status).toBe(403);
    expect((await call("demo-staff", `/leave/requests/${id}/cancel`, "POST")).status).toBe(200);
    expect(await annual("demo-staff")).toEqual(before);
  });
  it("lists people who are late back until somebody confirms the return", async () => {
    const late = async () => (await call("demo-hr", "/leave/requests?scope=team&late=true")).json.data.map((item: { id: string }) => item.id);
    expect(await late()).toContain("LV-0010");
    expect((await call("demo-hr", "/leave/requests/LV-0010/return", "POST", { returnedOn: today })).status).toBe(200);
    expect(await late()).not.toContain("LV-0010");
  });
  it("keeps the type of leave from colleagues, and the certificate from approvers", async () => {
    const calendar = JSON.stringify((await call("demo-staff", `/leave/calendar?month=${today.slice(0, 7)}`)).json);
    expect(calendar).not.toMatch(/annual|casual|sick|study/i);
    expect((await call("demo-staff", "/leave/team/balances")).status).toBe(403);
    expect((await read("demo-hr", "LV-0009")).info.attachments).toHaveLength(1);
    const files = [{ id: "f1", name: "certificate.pdf" }];
    const { id } = (await send("demo-staff", { typeId: "sick", end: addDays(values.start, 3), attachments: files })).json.data;
    expect((await read("demo-supervisor", id)).info.attachments).toBeNull();
    expect((await read("demo-staff", id)).info.attachments).toEqual(files);
  });
  it("lets only Group HR change the settings, and drops the sample mark", async () => {
    expect((await call("demo-auditor", "/settings/leave", "PATCH", { certificateAfterDays: 3 })).status).toBe(403);
    const { json } = await call("demo-hr", "/settings/leave", "PATCH", { certificateAfterDays: 3 });
    expect(json.data.certificateAfterDays).toEqual({ value: 3, sample: false });
    expect(json.data.carryOverDays.sample).toBe(true);
  });
});

describe("staff records", () => {
  const record = async (as: string, id = "demo-staff"): Promise<StaffDetail> => (await call(as, `/staff/${id}`)).json.data;

  it("shows each role only what it may see", async () => {
    expect((await call("demo-staff", "/staff/demo-supervisor")).status).toBe(403);
    expect((await call("demo-guest-house-manager", "/staff/demo-staff")).status).toBe(403);
    expect(await record("demo-unit-manager")).toMatchObject({ pay: null, documents: null, personal: null });
    expect((await record("demo-hr")).pay?.accountNumber).toMatch(/^•••• \d{4}$/);
    expect((await record("demo-staff")).pay?.accountNumber).toMatch(/^•••• \d{4}$/);
  });
  it("records who looks at the full numbers", async () => {
    expect((await call("demo-unit-manager", "/staff/demo-staff/pay/show", "POST")).status).toBe(403);
    expect((await call("demo-hr", "/staff/demo-staff/pay/show", "POST")).json.data.accountNumber).toMatch(/^\d{10}$/);
    expect(getStore().sensitiveViews).toMatchObject([{ viewerId: "demo-hr", personId: "demo-staff", what: "pay" }]);
  });
  it("adds a change to the history and waits for its date", async () => {
    const before = await record("demo-hr");
    const change = { type: "promotion", jobTitle: "Senior Attendant", reason: "Good work." };
    await call("demo-hr", "/staff/demo-staff/changes", "POST", { ...change, effectiveDate: addDays(today, 10) });
    const planned = await record("demo-hr");
    expect(planned.jobTitle).toBe(before.jobTitle);
    expect(planned.history[0]).toMatchObject({ isPlanned: true, reason: "Good work." });
    await call("demo-hr", "/staff/demo-staff/changes", "POST", { ...change, effectiveDate: today });
    const now = await record("demo-hr");
    expect(now.jobTitle).toBe("Senior Attendant");
    expect(now.history).toHaveLength(before.history.length + 2);
  });
  it("ends employment, closes the account and keeps the history", async () => {
    const exit = { reason: "Resigned.", done: [] };
    expect((await call("demo-hr", "/staff/demo-unit-manager/exit", "POST", { ...exit, lastDay: today })).status).toBe(422);
    expect((await call("demo-hr", "/staff/demo-hr/exit", "POST", { ...exit, lastDay: today })).status).toBe(422);
    expect((await call("demo-hr", "/staff/demo-staff/exit", "POST", { ...exit, lastDay: today })).status).toBe(201);
    expect((await record("demo-hr")).status).toBe("active");
    expect((await call("demo-hr", "/staff/staff-sm-checkout-1/exit", "POST", { ...exit, lastDay: addDays(today, -1) })).status).toBe(201);
    const left = await record("demo-hr", "staff-sm-checkout-1");
    expect(left).toMatchObject({ status: "ended", hasAccount: false });
    expect(left.history.length).toBeGreaterThan(1);
  });
  it("keeps an unfinished form for its owner only", async () => {
    await call("demo-hr", "/me/drafts/staff", "PUT", { values: { name: "Sample" } });
    expect((await call("demo-hr", "/me/drafts/staff")).json.data.values).toEqual({ name: "Sample" });
    expect((await call("demo-staff", "/me/drafts/staff")).json.data).toBeNull();
  });
});
