import { describe, expect, it } from "vitest";
import { FALLBACK_REASON, MANAGER_LEAVE_REASON, NO_DEAN_REASON, type RoutingRequest, previewRoute } from "@/lib/mock/approval-engine";
import { createStore } from "@/lib/mock/store";

const store = createStore();
const preview = (request: RoutingRequest) => previewRoute(store, request);
const labels = (request: RoutingRequest) => preview(request)?.steps.map((step) => step.label);

describe("approval routes from the blueprint", () => {
  it("leave: Supervisor, Unit Manager, Group HR, each a named person", () => {
    const result = preview({ module: "leave", orgNodeId: "sm-sales-floor", requesterId: "demo-staff", requestType: "annual", days: 10 });
    expect(result?.steps.map((step) => step.person?.id)).toEqual(["demo-supervisor", "demo-unit-manager", "demo-hr"]);
  });
  it("short casual leave in the Guest house needs the Unit Manager only", () => {
    const base = { module: "leave", orgNodeId: "gh-front-desk", requesterId: "staff-gh-front-desk-1", requestType: "casual" } as const;
    expect(labels({ ...base, days: 2 })).toEqual(["Unit Manager"]);
    expect(labels({ ...base, days: 3 })).toEqual(["Supervisor", "Unit Manager", "Group HR"]);
  });
  it("Block industry raw materials go through Central Store, and to the Group MD above ₦1,000,000", () => {
    const raw = { module: "requisition", requesterId: "demo-staff", itemCategory: "raw_materials" } as const;
    expect(labels({ ...raw, orgNodeId: "bl-production", amount: 1_000_000_00 })).toEqual(["Unit Manager", "Central Store", "Group Finance"]);
    expect(labels({ ...raw, orgNodeId: "bl-production", amount: 1_000_000_01 })).toEqual(["Unit Manager", "Central Store", "Group Finance", "Group MD"]);
    expect(labels({ ...raw, orgNodeId: "supermarket", amount: 5_000_000_00 })).toEqual(["Unit Manager", "Group Finance", "Group MD"]);
  });
  it("guest vouchers skip the Dean for an office without one", () => {
    const voucher = { module: "voucher", requesterId: "demo-requester" } as const;
    expect(preview({ ...voucher, orgNodeId: "sample-dept-a" })?.steps.map((step) => step.state)).toEqual(["waiting", "waiting", "waiting", "waiting"]);
    expect(preview({ ...voucher, orgNodeId: "sample-admin-office" })?.steps[1]).toMatchObject({ state: "skipped", reason: NO_DEAN_REASON });
  });
});

describe("the owner's decisions (docs/DECISIONS.md)", () => {
  it.each(["group-office", "central-store"])("the Group MD stands in once for staff in %s", (orgNodeId) => {
    const requesterId = orgNodeId === "group-office" ? "demo-auditor" : "demo-store";
    expect(labels({ module: "leave", orgNodeId, requesterId, requestType: "annual", days: 5 })).toEqual(["Group MD", "Group HR"]);
    for (const amount of [50_000_00, 5_000_000_00]) {
      expect(labels({ module: "requisition", orgNodeId, requesterId, amount })).toEqual(["Group MD", "Group Finance"]);
    }
  });
  it("every Group office and Central store person has someone else to approve", () => {
    for (const person of store.people.filter((p) => ["group-office", "central-store"].includes(p.org_node_id))) {
      for (const routing of [{ module: "leave", days: 5 }, { module: "requisition", amount: 100 }] as const) {
        const result = preview({ ...routing, orgNodeId: person.org_node_id, requesterId: person.id });
        expect(result?.canSubmit).toBe(true);
        expect(result?.steps.filter((step) => step.state === "waiting").every((step) => step.person?.id !== person.id)).toBe(true);
      }
    }
  });
  it("sends every Unit Manager's own leave straight to Group HR", () => {
    const managers = store.people.filter((person) => person.roles.some((role) => role.roleId === "unit_manager"));
    expect(managers).toHaveLength(7);
    for (const manager of managers) {
      const result = preview({ module: "leave", orgNodeId: manager.org_node_id, requesterId: manager.id, requestType: "annual", days: 5 });
      expect(result?.steps.map((step) => [step.label, step.state]), manager.id).toEqual([["Supervisor", "skipped"], ["Unit Manager", "skipped"], ["Group HR", "waiting"]]);
      expect(result?.steps[0].reason).toBe(MANAGER_LEAVE_REASON);
      expect(result?.canSubmit).toBe(true);
    }
  });
  it("still asks the Unit Manager about a Supervisor's own leave", () => {
    const result = preview({ module: "leave", orgNodeId: "sm-sales-floor", requesterId: "demo-supervisor", requestType: "annual", days: 5 });
    expect(result?.steps.map((step) => step.state)).toEqual(["skipped", "waiting", "waiting"]);
  });
  it("sends leave to Group HR when the requester is the only approver", () => {
    const result = preview({ module: "leave", orgNodeId: "guest-house", requesterId: "demo-guest-house-manager", requestType: "casual", days: 1 });
    expect(result?.steps.map((step) => [step.label, step.state])).toEqual([["Unit Manager", "skipped"], ["Group HR", "waiting"]]);
    expect(result?.steps[1].reason).toBe(FALLBACK_REASON);
    expect(result?.canSubmit).toBe(true);
  });
  it("sends a requisition to Group Finance when the requester is the only approver", () => {
    const custom = createStore();
    for (const rule of custom.approvalRules) if (rule.module === "requisition") rule.steps = rule.steps.slice(0, 1);
    const result = previewRoute(custom, { module: "requisition", orgNodeId: "supermarket", requesterId: "demo-unit-manager", amount: 100 });
    expect(result?.steps.map((step) => step.label)).toEqual(["Unit Manager", "Group Finance"]);
  });
});

describe("requests nobody can approve", () => {
  it("blocks when the fallback approver is also the requester", () => {
    const custom = createStore();
    for (const rule of custom.approvalRules) if (rule.module === "leave") rule.steps = rule.steps.slice(-1);
    const result = previewRoute(custom, { module: "leave", orgNodeId: "supermarket", requesterId: "demo-hr" });
    expect(result?.canSubmit).toBe(false);
    expect(result?.problem).toMatch(/Nobody is left/);
  });
  it("blocks when a role is empty", () => {
    const result = preview({ module: "requisition", orgNodeId: "sample-unit", requesterId: "demo-staff", amount: 1 });
    expect(result?.steps[0].state).toBe("unassigned");
    expect(result?.canSubmit).toBe(false);
  });
  it("finds no rule when the amount is missing", () => {
    expect(preview({ module: "requisition", orgNodeId: "supermarket", requesterId: "demo-staff" })).toBeNull();
  });
});
