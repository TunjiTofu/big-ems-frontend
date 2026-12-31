// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalDetail, ApprovalItem } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { handleMockRequest } from "@/lib/mock/router";
import { getStore, resetStore } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";

async function call(as: string, path: string, { method = "GET", body }: { method?: string; body?: unknown } = {}) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const response = await handleMockRequest(
    new Request(url, { method, headers: { Cookie: `${SESSION_COOKIE}=${as}` }, body: body === undefined ? undefined : JSON.stringify(body) }),
    url.pathname.replace("/api/v1/", "").split("/"),
  );
  const raw = await response.text();
  return { status: response.status, json: raw ? JSON.parse(raw) : null };
}
const inbox = async (as: string, query = "") => (await call(as, `/approvals${query}`)).json;
const ids = async (as: string, query = "") => (await inbox(as, query)).data.map((item: ApprovalItem) => item.id);
const open = async (as: string, id: string): Promise<ApprovalDetail> => (await call(as, `/approvals/${id}`)).json.data;
async function decide(as: string, id: string, action: string, comment = "") {
  const item = getStore().requests.find((request) => request.id === id)!;
  const stepId = item.steps.find((step) => step.state === "current")?.id ?? "none";
  return call(as, `/approvals/${id}/decision`, { method: "POST", body: { stepId, action, comment } });
}
const today = todayInLagos();
/** Group HR assigns, unless `as` says otherwise. */
const delegate = (approverId: string, deputyId: string, more: object = {}, as = "demo-hr") =>
  call(as, "/delegations", { method: "POST", body: { approverId, deputyId, startDate: today, endDate: addDays(today, 5), modules: ["leave", "requisition"], ...more } });

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("inbox", () => {
  it("lists what waits on a person, oldest first, with counts for every tab", async () => {
    const { data, meta } = await inbox("demo-unit-manager");
    expect(data.map((item: ApprovalItem) => item.id)).toEqual(["LV-0023", "RQ-0030", "RQ-0029"]);
    expect(meta.counts).toEqual({ waiting: 3, done: 7, delegated: 1 });
  });
  it("gives every approver on the demo sign-in page something to decide", async () => {
    for (const as of ["demo-supervisor", "demo-unit-manager", "demo-guest-house-manager", "demo-hr", "demo-finance", "demo-md", "demo-store", "demo-hod", "demo-dean", "demo-director", "demo-president"]) {
      expect((await ids(as)).length, as).toBeGreaterThan(0);
    }
  });
  it("filters by type, unit and age", async () => {
    expect(await ids("demo-unit-manager", "?module=leave")).toEqual(["LV-0023"]);
    expect(await ids("demo-unit-manager", "?olderThanDays=1")).toEqual(["LV-0023", "RQ-0030"]);
    expect(await ids("demo-finance", "?orgNodeId=restaurants")).toEqual(["RQ-0031"]);
    expect((await call("demo-finance", "/approvals?tab=nothing")).status).toBe(422);
  });
  it("never puts a person's own request in front of them", async () => {
    for (const person of getStore().people.filter((candidate) => candidate.demoRole)) {
      const { data } = await inbox(person.id);
      expect(data.every((item: ApprovalItem) => item.requester.id !== person.id), person.id).toBe(true);
    }
  });
});

describe("opening a request", () => {
  it("shows what a leave decision needs, without the type of a colleague's leave", async () => {
    const { info } = await open("demo-supervisor", "LV-0022");
    if (info.kind !== "leave") throw new Error("not leave");
    expect(info.days.workingDays).toBeLessThanOrEqual(10);
    expect(info.balance!.before - info.balance!.after).toBe(info.days.workingDays);
    expect(info.clashes).toHaveLength(1);
    expect(Object.keys(info.clashes[0]).sort()).toEqual(["end", "name", "start"]);
    expect(info.staffing.shortDates.length).toBeGreaterThan(0);
  });
  it("shows the remaining limit, and prices the guide's voucher at ₦305,000", async () => {
    const requisition = await open("demo-unit-manager", "RQ-0030");
    expect(requisition.info).toMatchObject({ kind: "requisition", limit: { budgetLine: "Repairs", remaining: 470_000_00 } });
    expect((await open("demo-dean", "GV-0052")).amount).toBe(305_000_00);
  });
  it("lets the requester, the approvers and viewers in, and refuses everyone else the same way", async () => {
    for (const as of ["demo-staff", "demo-supervisor", "demo-unit-manager", "demo-hr", "demo-auditor"]) expect((await call(as, "/approvals/LV-0022")).status, as).toBe(200);
    expect((await call("demo-guest-house-manager", "/approvals/LV-0022")).status).toBe(403);
    expect((await call("demo-staff", "/approvals/GV-0052")).status).toBe(403);
    expect((await call("demo-staff", "/approvals/LV-9999")).status).toBe(403);
  });
});

describe("deciding", () => {
  it("moves leave through its chain, tells people, and takes the days off the balance", async () => {
    const balance = async () => (await call("demo-staff", "/leave/balances")).json.data[0].remaining;
    const before = await balance();
    const { info } = await open("demo-staff", "LV-0022");
    expect((await decide("demo-supervisor", "LV-0022", "approve", "Fine.")).status).toBe(200);
    expect(await ids("demo-unit-manager")).toContain("LV-0022");
    expect((await call("demo-unit-manager", "/notifications")).json.data[0]).toMatchObject({ title: "Leave request LV-0022 needs your approval", read: false });
    await decide("demo-unit-manager", "LV-0022", "approve");
    expect(await balance()).toBe(before);
    const { json } = await decide("demo-hr", "LV-0022", "approve");
    expect(json.data.status).toBe("approved");
    expect(await balance()).toBe(before - (info.kind === "leave" ? info.days.workingDays : 0));
    expect((await call("demo-staff", "/notifications")).json.data[0].title).toBe("Leave request LV-0022 was approved");
    expect((await call("demo-staff", "/me/requests")).json.data.map((item: ApprovalItem) => item.id)).toEqual(["RQ-0028", "LV-0018"]);
  });
  it("needs a comment to return or decline", async () => {
    for (const action of ["return", "decline"]) expect((await decide("demo-supervisor", "LV-0022", action, "  ")).json.errors).toHaveProperty("comment");
    expect((await decide("demo-supervisor", "LV-0022", "return", "Choose other dates.")).json.data.status).toBe("returned");
  });
  it("refuses the wrong person, the requester and a step that comes later", async () => {
    expect((await decide("demo-staff", "LV-0022", "approve")).status).toBe(403);
    expect((await decide("demo-unit-manager", "LV-0022", "approve")).status).toBe(403);
    expect((await decide("demo-auditor", "LV-0022", "approve")).status).toBe(403);
  });
  it("answers 409 when the step has already been decided", async () => {
    const stepId = (await open("demo-supervisor", "LV-0022")).steps.find((step) => step.state === "current")!.id;
    await decide("demo-supervisor", "LV-0022", "approve");
    const again = await call("demo-supervisor", "/approvals/LV-0022/decision", { method: "POST", body: { stepId, action: "decline", comment: "x" } });
    expect(again.status).toBe(409);
    expect((await open("demo-supervisor", "LV-0022")).outcome).toMatchObject({ action: "approve", person: { id: "demo-supervisor" } });
  });
});

describe("delegation", () => {
  it("hands waiting requests to the deputy and records both names", async () => {
    expect((await delegate("demo-unit-manager", "demo-supervisor")).status).toBe(201);
    expect(await ids("demo-unit-manager")).toEqual([]);
    expect(await ids("demo-unit-manager", "?tab=delegated")).toHaveLength(4);
    expect((await call("demo-unit-manager", "/me/summary")).json.data.delegation.endDate).toBe(addDays(today, 5));
    expect((await decide("demo-unit-manager", "RQ-0029", "approve")).status).toBe(403);
    expect((await decide("demo-supervisor", "RQ-0029", "approve")).status).toBe(200);
    const item = await open("demo-unit-manager", "RQ-0029");
    expect(item.steps[1]).toMatchObject({ person: { id: "demo-supervisor" }, state: "done" });
    expect(item.steps[1].signedFor).toBe(getStore().people.find((person) => person.id === "demo-unit-manager")!.name);
    expect(item.outcome?.person.id).toBe("demo-supervisor");
  });
  it("leaves the deputy's own request with the approver", async () => {
    await delegate("demo-supervisor", "demo-staff", { modules: ["leave"] });
    expect(await ids("demo-supervisor")).toEqual(["LV-0022"]);
    expect(await ids("demo-staff")).toEqual(["LV-0021"]);
  });
  it("covers only the chosen types and dates, and ends at once", async () => {
    await delegate("demo-unit-manager", "demo-supervisor", { modules: ["leave"] });
    expect(await ids("demo-unit-manager")).toEqual(["RQ-0030", "RQ-0029"]);
    const { data } = (await call("demo-unit-manager", "/me/delegations")).json;
    expect((await call("demo-unit-manager", `/delegations/${data[0].id}`, { method: "DELETE" })).status).toBe(403);
    expect(await ids("demo-unit-manager")).toHaveLength(2);
    expect((await call("demo-md", `/delegations/${data[0].id}`, { method: "DELETE" })).status).toBe(204);
    expect((await call("demo-md", `/delegations/${data[0].id}`, { method: "DELETE" })).status).toBe(404);
    expect(await ids("demo-unit-manager")).toHaveLength(3);
    await delegate("demo-unit-manager", "demo-supervisor", { startDate: addDays(today, 1) });
    expect(await ids("demo-unit-manager")).toHaveLength(3);
  });
  it("checks the deputy, dates, overlaps and permission", async () => {
    const errors = async (more: object, deputyId = "demo-supervisor") => Object.keys((await delegate("demo-unit-manager", deputyId, more)).json.errors ?? {});
    expect(await errors({}, "demo-unit-manager")).toEqual(["deputyId"]);
    expect(await errors({}, "demo-dean")).toEqual(["deputyId"]);
    expect(await errors({ startDate: addDays(today, -1) })).toEqual(["startDate"]);
    expect(await errors({ endDate: addDays(today, -1) })).toEqual(["endDate"]);
    expect(await errors({ modules: [] })).toEqual(["modules"]);
    expect(await errors({})).toEqual([]);
    expect(await errors({})).toEqual(["startDate"]);
    expect(await errors({ modules: ["voucher"], startDate: addDays(today, 9), endDate: addDays(today, 9) })).toEqual(["modules"]);
    expect(Object.keys((await delegate("demo-staff", "demo-supervisor")).json.errors)).toEqual(["approverId"]);
  });
  it("lets only Group HR and the Group MD assign, list or search", async () => {
    for (const person of getStore().people.filter((candidate) => candidate.demoRole)) {
      resetStore();
      const isAllowed = person.id === "demo-hr" || person.id === "demo-md";
      const answers = [
        await delegate("demo-supervisor", "demo-staff", { modules: ["leave"] }, person.id),
        await call(person.id, "/delegations"),
        await call(person.id, "/delegations/approvers"),
        await call(person.id, "/delegations/deputies?approverId=demo-supervisor"),
      ];
      expect(answers.map(({ status }) => status), person.id).toEqual(isAllowed ? [201, 200, 200, 200] : [403, 403, 403, 403]);
    }
  });
  it("tells both people, and covers university signatories", async () => {
    expect((await delegate("demo-dean", "demo-hod", { modules: ["voucher"] }, "demo-md")).status).toBe(201);
    const name = (id: string) => getStore().people.find((person) => person.id === id)!.name;
    expect((await call("demo-dean", "/notifications")).json.data[0].title).toContain(`${name("demo-hod")} is your deputy`);
    expect((await call("demo-hod", "/notifications")).json.data[0].title).toContain(`You are the deputy for ${name("demo-dean")}`);
    expect((await call("demo-dean", "/me/delegations")).json.data).toHaveLength(1);
    const { data } = (await call("demo-hr", "/delegations/approvers?search=" + encodeURIComponent(name("demo-dean")))).json;
    expect(data[0]).toMatchObject({ id: "demo-dean", modules: ["voucher"] });
  });
});

describe("notifications, corrections and home", () => {
  it("marks one or all as read, never someone else's", async () => {
    const { data } = (await call("demo-staff", "/notifications")).json;
    expect(data[0]).not.toHaveProperty("personId");
    expect((await call("demo-hr", `/notifications/${data[0].id}/read`, { method: "POST" })).status).toBe(404);
    expect((await call("demo-staff", "/notifications/read", { method: "POST" })).status).toBe(204);
    expect((await call("demo-staff", "/me/summary")).json.data.unreadNotifications).toBe(0);
    expect((await call("demo-hr", "/me/summary")).json.data.unreadNotifications).toBe(2);
  });
  it("notifies nobody about an event the Super Admin has turned off", async () => {
    const settings = [{ event: "approval_waiting", enabled: false }];
    const saved = await call("demo-admin", "/admin/notification-events", { method: "PUT", body: { settings } });
    expect(saved.json.data.filter((item: { enabled: boolean }) => !item.enabled)).toEqual(settings);
    await decide("demo-supervisor", "LV-0022", "approve");
    expect((await call("demo-unit-manager", "/me/summary")).json.data).toMatchObject({ approvalsWaiting: 4, unreadNotifications: 1 });
    await decide("demo-unit-manager", "RQ-0029", "return", "Add sizes.");
    const requesterId = getStore().requests.find((request) => request.id === "RQ-0029")!.requesterId;
    expect(getStore().notifications.at(-1)).toMatchObject({ personId: requesterId, event: "request_decided" });
  });
  it("lets only the Super Admin change events; the Auditor may look", async () => {
    for (const person of getStore().people.filter((candidate) => candidate.demoRole)) {
      const put = await call(person.id, "/admin/notification-events", { method: "PUT", body: { settings: [] } });
      expect(put.status, person.id).toBe(person.id.startsWith("demo-admin") ? 200 : 403);
      const get = await call(person.id, "/admin/notification-events");
      expect(get.status, person.id).toBe(["demo-admin", "demo-admin-2", "demo-auditor"].includes(person.id) ? 200 : 403);
    }
  });
  it("leaves SMS as each person's own choice, off at first", async () => {
    const sms = async (as: string) => (await call(as, "/me/notification-preferences")).json.data;
    expect(await sms("demo-staff")).toEqual({ sms: false });
    await call("demo-staff", "/me/notification-preferences", { method: "PUT", body: { sms: true, email: false } });
    expect(await sms("demo-staff")).toEqual({ sms: true });
    expect(await sms("demo-hr")).toEqual({ sms: false });
  });
  it("sends a correction to Group HR for staff and to BIG ICT for the university", async () => {
    const body = { field: "Name", details: "The spelling is wrong." };
    expect((await call("demo-staff", "/me/corrections", { method: "POST", body })).json.data.sentTo).toBe("Group HR");
    expect((await call("demo-hr", "/notifications")).json.data[0].title).toMatch(/asked for a correction/);
    expect((await call("demo-dean", "/me/corrections", { method: "POST", body })).json.data.sentTo).toBe("BIG ICT");
    expect((await call("demo-staff", "/me/corrections", { method: "POST", body: {} })).status).toBe(422);
  });
  it("limits home data to the person's role and scope", async () => {
    const week = `?from=${addDays(today, -7)}&to=${addDays(today, 7)}`;
    expect((await call("demo-staff", `/leave/away${week}`)).status).toBe(403);
    expect((await call("demo-unit-manager", `/leave/away${week}`)).json.data).toHaveLength(1);
    expect((await call("demo-hr", `/leave/away${week}`)).json.data).toHaveLength(3);
    expect((await call("demo-staff", "/appraisals/overdue")).status).toBe(403);
    expect((await call("demo-staff", "/vouchers/settlement-summary")).status).toBe(403);
    expect((await call("demo-finance", "/vouchers/settlement-summary")).json.data.count).toBe(2);
    const notices = async (as: string) => (await call(as, "/notices")).json.data.map((notice: { audience: string }) => notice.audience);
    expect(await notices("demo-staff")).not.toContain("Guest house");
    expect(await notices("demo-guest-house-manager")).toContain("Guest house");
  });
});
