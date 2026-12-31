// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessChange, AccessChangeList, AccessReviewList, AccountDetail, AuditEntry, OrgNodeDetail, RoleChangeCheck, RoleDetail, RoleGrantCheck, RuleBook } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { grantsFor } from "@/lib/mock/http";
import { handleMockRequest } from "@/lib/mock/router";
import { findPerson, getStore, resetStore } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";

async function call<T = unknown>(as: string | null, path: string, method = "GET", body?: unknown) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const response = await handleMockRequest(new Request(url, { method, headers: as ? { Cookie: `${SESSION_COOKIE}=${as}` } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), url.pathname.replace("/api/v1/", "").split("/"));
  const raw = await response.text();
  return { status: response.status, json: (raw ? JSON.parse(raw) : null) as { data: T; meta: { waitingFor: string | null }; message?: string; errors?: Record<string, string[]> } };
}
const ADMIN = "demo-admin";
const SECOND = "demo-admin-2";
const today = todayInLagos();
const give = (as: string, personId: string, body: object) => call<AccountDetail>(as, `/admin/accounts/${personId}/roles`, "POST", { orgNodeId: "big", ...body });
const holds = (personId: string, permission: string) => grantsFor(getStore(), findPerson(getStore(), personId)!).some((grant) => grant.permission === permission);
const role = async (body: object = {}) => (await call<RoleDetail>(ADMIN, "/admin/roles", "POST", { name: "Stock clerk", description: "Counts the stock.", permissions: ["requisition.view"], ...body })).json.data;

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("access comes from roles only", () => {
  it("gives a role for a time, at a place", async () => {
    const clerk = await role();
    const id = "staff-bk-books-1";
    await give(ADMIN, id, { roleId: clerk.id, orgNodeId: "bookshop", from: addDays(today, 3), until: addDays(today, 9) });
    expect(holds(id, "requisition.view")).toBe(false);
    const held = findPerson(getStore(), id)!.roles.at(-1)!;
    held.from = today;
    expect(grantsFor(getStore(), findPerson(getStore(), id)!)).toContainEqual({ permission: "requisition.view", scopePath: "big.bookshop" });
    Object.assign(held, { from: null, until: addDays(today, -1) });
    expect(holds(id, "requisition.view")).toBe(false);
  });

  it("has no way to give one person a single permission", async () => {
    expect((await call(ADMIN, "/admin/accounts/demo-staff/permissions", "POST", { permission: "audit.view" })).status).toBe(404);
  });

  it("says what a person can do and which role gives it", async () => {
    const { data } = (await call<AccountDetail>(ADMIN, "/admin/accounts/demo-guest-house-manager")).json;
    expect(data.access.find(({ permission }) => permission === "voucher.price.edit")?.sources).toEqual([{ role: "Guest House Manager", place: "Guest house" }]);
  });

  it("ticks View along with Edit, and refuses a permission that does not exist", async () => {
    expect((await role({ permissions: ["staff.edit"] })).permissions).toEqual(["staff.view", "staff.edit"]);
    expect((await call(ADMIN, "/admin/roles", "POST", { name: "X", description: "X", permissions: ["staff.fire"] })).status).toBe(422);
  });

  it("stops everything a retired role gave, and keeps rules working", async () => {
    expect((await call(ADMIN, "/admin/roles/dean/retire", "POST")).json.message).toMatch(/approval rule sends/);
    expect((await call(ADMIN, "/admin/roles/guest_house_manager/retire", "POST")).json.message).toMatch(/1 person holds/);
    expect((await call(ADMIN, "/admin/roles/staff/retire", "POST")).json.message).toMatch(/needs this role/);
    expect((await call(ADMIN, "/admin/roles/supervisor", "PUT", { name: "Supervisor", description: "x", permissions: ["leave.view"] })).json.errors).toHaveProperty("permissions");
  });

  it("deletes only a role that nobody has held", async () => {
    const clerk = await role();
    await give(ADMIN, "demo-staff", { roleId: clerk.id, orgNodeId: "supermarket" });
    expect((await call(ADMIN, `/admin/roles/${clerk.id}`, "DELETE")).status).toBe(422);
    const other = await role({ name: "Other" });
    expect((await call(ADMIN, `/admin/roles/${other.id}`, "DELETE")).status).toBe(204);
  });
});

describe("safety locks", () => {
  it("lets nobody change their own access", async () => {
    expect((await give(ADMIN, ADMIN, { roleId: "group_md" })).json.message).toMatch(/your own access/);
    expect((await call(ADMIN, `/admin/accounts/${ADMIN}/block`, "POST", { reason: "x" })).status).toBe(422);
    expect((await call(ADMIN, "/admin/roles/super_admin", "PUT", { name: "Super Admin", description: "x", permissions: ["audit.view"] })).json.message).toMatch(/You hold this role/);
  });

  it("keeps two Super Admins", async () => {
    const held = findPerson(getStore(), SECOND)!.roles[0].id;
    expect((await call(ADMIN, `/admin/accounts/${SECOND}/roles/${held}/end`, "POST")).json.message).toMatch(/needs two Super Admins/);
    expect((await call(ADMIN, `/admin/accounts/${SECOND}/block`, "POST", { reason: "x" })).json.message).toMatch(/needs two Super Admins/);
  });

  it("keeps admin rights for the whole group", async () => {
    expect((await give(ADMIN, "demo-md", { roleId: "super_admin", orgNodeId: "bookshop" })).json.errors).toHaveProperty("orgNodeId");
  });

  it("refuses everybody else", async () => {
    for (const as of ["demo-staff", "demo-hr", "demo-md"]) for (const path of ["/admin/accounts", "/admin/roles", "/admin/access-changes", "/admin/access-reviews", "/admin/organisation", "/admin/rule-book", "/audit-log"])
      expect((await call(as, path)).status, `${as} ${path}`).toBe(403);
    // The Internal Auditor sees everything here and changes nothing.
    expect((await call("demo-auditor", "/admin/roles")).status).toBe(200);
    expect((await give("demo-auditor", "demo-staff", { roleId: "dean" })).status).toBe(403);
    expect((await call("demo-auditor", "/settings/system", "PATCH", {})).status).toBe(403);
  });

  it("stops a blocked person at once", async () => {
    expect((await call("demo-staff", "/me")).status).toBe(200);
    await call(ADMIN, "/admin/accounts/demo-staff/block", "POST", { reason: "Lost phone." });
    expect((await call("demo-staff", "/me")).status).toBe(401);
    expect((await call(null, "/session", "POST", { personId: "demo-staff" })).json.message).toMatch(/blocked/);
    await call(ADMIN, "/admin/accounts/demo-staff/unblock", "POST");
    expect((await call("demo-staff", "/me")).status).toBe(200);
  });
});

describe("sensitive access", () => {
  it("waits for a Super Admin who neither asked nor receives it", async () => {
    const { json, status } = await give(ADMIN, "demo-md", { roleId: "group_hr" });
    expect(status).toBe(201);
    expect(json.meta.waitingFor).toBe("AC-0003");
    expect(json.data.grants.find(({ state }) => state === "waiting")?.role.name).toBe("Group HR");
    expect(holds("demo-md", "staff.sensitive.view")).toBe(false);
    const decide = (as: string) => call<AccessChange>(as, "/admin/access-changes/AC-0003/decision", "POST", { action: "approve" });
    expect((await decide(ADMIN)).json.message).toMatch(/You asked for this/);
    expect((await decide("demo-auditor")).status).toBe(403);
    expect((await decide(SECOND)).json.data.state).toBe("approved");
    expect(holds("demo-md", "staff.sensitive.view")).toBe(true);
    expect((await decide(SECOND)).json.message).toMatch(/already been decided/);
  });

  it("asks why when it is declined, and can be withdrawn", async () => {
    expect((await call(ADMIN, "/admin/access-changes/AC-0002/decision", "POST", { action: "decline" })).json.errors).toHaveProperty("comment");
    expect((await call(ADMIN, "/admin/access-changes/AC-0002/withdraw", "POST")).status).toBe(403);
    expect((await call<AccessChange>(SECOND, "/admin/access-changes/AC-0002/withdraw", "POST")).json.data.state).toBe("withdrawn");
    const { json } = await call(ADMIN, "/admin/access-changes?tab=decided");
    expect((json as unknown as AccessChangeList).meta.counts).toEqual({ waiting: 0, decided: 2 });
  });

  it("needs approval when a role that people hold gains it", async () => {
    const body = { name: "Unit Manager", description: "x", permissions: [...getStore().roles.find(({ id }) => id === "unit_manager")!.permissions, "staff.sensitive.view"] };
    const check = (await call<RoleChangeCheck>(ADMIN, "/admin/roles/unit_manager/check", "POST", body)).json.data;
    expect(check).toMatchObject({ added: ["staff.sensitive.view"], removed: [], sensitive: ["staff.sensitive.view"], needsApproval: true, people: 7 });
    const saved = (await call<RoleDetail>(ADMIN, "/admin/roles/unit_manager", "PUT", body)).json;
    expect(saved.data).toMatchObject({ waitingChange: saved.meta.waitingFor, changeProblem: "A change to this role is waiting for approval." });
    expect(holds("demo-unit-manager", "staff.sensitive.view")).toBe(false);
    await call(SECOND, `/admin/access-changes/${saved.meta.waitingFor}/decision`, "POST", { action: "approve" });
    expect(holds("demo-unit-manager", "staff.sensitive.view")).toBe(true);
  });
});

describe("conflicts", () => {
  it("warns, asks why and shows the reason in the review", async () => {
    const input = { roleId: "head_of_department", orgNodeId: "sample-dept-a" };
    expect((await call<RoleGrantCheck>(ADMIN, "/admin/accounts/demo-requester/roles/check", "POST", input)).json.data.conflicts.map(({ id }) => id)).toEqual(["voucher"]);
    expect((await give(ADMIN, "demo-requester", input)).json.errors).toHaveProperty("reason");
    expect((await give(ADMIN, "demo-requester", { ...input, reason: "Covers for the Head." })).json.data.conflicts[0].reason).toBe("Covers for the Head.");
    const rows = (await call(ADMIN, "/admin/access-reviews?tab=conflicts")).json as unknown as AccessReviewList;
    expect(rows.data.map(({ id }) => id).sort()).toEqual(["demo-finance", "demo-requester"]);
  });
});

describe("access reviews", () => {
  it("checks everybody, but nobody checks themselves", async () => {
    const review = (as: string, id: string, body: object) => call(as, `/admin/access-reviews/${id}`, "POST", body);
    expect((await review(ADMIN, ADMIN, { decision: "keep" })).json.message).toMatch(/your own access/);
    expect((await review(ADMIN, "demo-md", { decision: "change" })).json.errors).toHaveProperty("note");
    expect((await review(ADMIN, "demo-md", { decision: "keep" })).status).toBe(200);
    expect((await call(ADMIN, "/admin/access-reviews/keep", "POST", { ids: ["demo-finance"] })).json.message).toMatch(/one by one/);
    expect((await call<{ done: number }>(ADMIN, "/admin/access-reviews/keep", "POST", { ids: ["demo-staff", "demo-supervisor"] })).json.data.done).toBe(2);
  });

  it("starts again after three months", async () => {
    const store = getStore();
    store.reviewRounds[0].startedOn = addDays(today, -100);
    const { meta } = (await call(ADMIN, "/admin/access-reviews?tab=done")).json as unknown as AccessReviewList;
    expect(meta.counts.done).toBe(0);
    expect(store.reviewRounds).toHaveLength(2);
  });
});

describe("organisation", () => {
  const unit = { template: "Retail", name: "Pharmacy", shiftBased: false, workingWeek: [1, 2, 3, 4, 5], departments: ["Counter", "Stockroom"], managerId: "demo-supervisor" };
  it("adds a unit that works at once", async () => {
    const { json, status } = await call<OrgNodeDetail>(ADMIN, "/admin/organisation/units", "POST", unit);
    expect(status).toBe(201);
    expect(json.data).toMatchObject({ id: "pharmacy", path: "big.pharmacy", manager: { id: "demo-supervisor" } });
    const route = await call<{ steps: { role: string; person: { id: string } | null }[] }>(ADMIN, "/approval-rules/preview", "POST", { module: "requisition", org_node_id: "pharmacy-counter", amount: 5_000_00, requesterId: "demo-staff" });
    expect(route.json.data.steps[0].person?.id).toBe("demo-supervisor");
    expect((await call(ADMIN, "/admin/organisation/units", "POST", unit)).json.errors).toHaveProperty("name");
    expect((await call(ADMIN, "/admin/organisation/units", "POST", { ...unit, name: "Two", departments: ["A", "a"] })).json.errors).toHaveProperty("departments");
  });

  it("closes only what is empty", async () => {
    expect((await call(ADMIN, "/admin/organisation/bookshop/close", "POST")).json.message).toMatch(/still work here/);
    expect((await call(ADMIN, "/admin/organisation/sample-unit/close", "POST")).json.message).toMatch(/open departments/);
    await call(ADMIN, "/admin/organisation/su-department/close", "POST");
    expect((await call(ADMIN, "/admin/organisation/sample-unit/close", "POST")).status).toBe(200);
    const { data } = (await call<{ id: string }[]>("demo-staff", "/org-nodes?perPage=100")).json;
    expect(data.some(({ id }) => id === "sample-unit")).toBe(false);
  });
});

describe("approval rules", () => {
  const step = (name: string) => ({ role: name, deadlineHours: 24 });
  it("uses a new rule for the next request, and warns about gaps", async () => {
    const rule = { module: "leave", org_node_id: "bookshop", requestType: "study", steps: [step("group_hr")] };
    expect((await call<RuleBook>(ADMIN, "/approval-rules", "POST", rule)).json.data.warnings).toEqual([]);
    const preview = await call<{ steps: unknown[] }>(ADMIN, "/approval-rules/preview", "POST", { module: "leave", org_node_id: "bk-books", requestType: "study", requesterId: "demo-staff" });
    expect(preview.json.data.steps).toHaveLength(1);
    expect((await call(ADMIN, "/approval-rules", "POST", rule)).json.message).toMatch(/already covers/);
    expect((await call<RuleBook>(ADMIN, "/approval-rules/requisition-above-1m", "DELETE")).json.data.warnings[0].kind).toBe("gap");
  });
  it("refuses a role that may not approve", async () => {
    expect((await call(ADMIN, "/approval-rules", "POST", { module: "leave", steps: [step("dean")] })).json.errors).toHaveProperty("steps");
  });
});

describe("settings and the audit log", () => {
  const settings = { idleSignOutMinutes: 20, recycleBinDays: 30, storagePerPersonMb: 1024, storagePerUnitMb: 10240, outsideSharing: false };
  it("writes what changed, before and after", async () => {
    expect((await call(ADMIN, "/settings/system", "PATCH", settings)).status).toBe(200);
    const { data } = (await call<AuditEntry[]>("demo-auditor", "/audit-log")).json;
    expect(data[0]).toMatchObject({ action: "System settings changed", person: { id: ADMIN }, changes: [{ field: "Sign out after (minutes)", before: "30", after: "20" }] });
    expect((await call(ADMIN, "/settings/system", "PATCH", { ...settings, idleSignOutMinutes: 0 })).json.errors).toHaveProperty("idleSignOutMinutes");
  });
  it("cannot be changed, and can be searched", async () => {
    for (const method of ["DELETE", "POST", "PATCH", "PUT"]) expect((await call(ADMIN, "/audit-log", method, {})).status).toBe(405);
    const { data } = (await call<AuditEntry[]>(ADMIN, "/audit-log?module=file")).json;
    expect(data.length).toBeGreaterThan(0);
    expect(data.every(({ module }) => module === "file")).toBe(true);
    expect((await call<AuditEntry[]>(ADMIN, `/audit-log?from=${addDays(today, 1)}`)).json.data).toEqual([]);
  });
});
