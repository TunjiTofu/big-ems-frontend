import type {
  ApprovalModule,
  ApprovalPreview,
  ApprovalPreviewStep,
  ApprovalRule,
  ApprovalRuleStep,
  OrgNode,
} from "@/lib/api/types";
import { isWithin } from "@/lib/permissions";
import { rolesOf } from "@/lib/mock/roles";
import { type MockStore, findNode } from "@/lib/mock/store";

export type RoutingRequest = {
  module: ApprovalModule;
  orgNodeId: string;
  requesterId: string;
  requestType?: string;
  itemCategory?: string;
  amount?: number;
  days?: number;
};

export const OWN_REQUEST_REASON = "Skipped: requester cannot approve their own request";
export const MANAGER_LEAVE_REASON = "Skipped: a Unit Manager's own leave goes to Group HR";
export const FALLBACK_REASON = "Added: nobody else is left to approve this request";
export const NO_DEAN_REASON = "Skipped: this office has no Dean";

function ruleMatches(store: MockStore, rule: ApprovalRule, request: RoutingRequest, path: string) {
  if (rule.module !== request.module) return false;
  if (rule.org_node_id !== null) {
    const node = findNode(store, rule.org_node_id);
    if (!node || !isWithin(path, node.path)) return false;
  }
  if (rule.requestType !== null && rule.requestType !== request.requestType) return false;
  if (rule.itemCategory !== null && rule.itemCategory !== request.itemCategory) return false;
  // A rule with a limit never matches a request that did not state the figure.
  if (rule.minAmount !== null && !(request.amount !== undefined && request.amount >= rule.minAmount)) return false;
  if (rule.maxAmount !== null && !(request.amount !== undefined && request.amount <= rule.maxAmount)) return false;
  if (rule.maxDays !== null && !(request.days !== undefined && request.days <= rule.maxDays)) return false;
  return true;
}

export function findRule(store: MockStore, request: RoutingRequest): ApprovalRule | null {
  const path = findNode(store, request.orgNodeId)?.path;
  if (!path) return null;
  return (
    store.approvalRules
      .filter((rule) => ruleMatches(store, rule, request, path))
      .sort((a, b) => b.priority - a.priority || (a.maxDays ?? Infinity) - (b.maxDays ?? Infinity))[0] ?? null
  );
}

/** The active person holding `role` nearest above the request in the organisation tree. */
function findApprover(store: MockStore, role: string, path: string) {
  let best: { depth: number; id: string; name: string } | null = null;
  for (const person of store.people) {
    if (person.status !== "active") continue;
    for (const assignment of rolesOf(store, person)) {
      if (assignment.role.id !== role || assignment.orgNodeId === null) continue;
      const scope = findNode(store, assignment.orgNodeId);
      if (!scope || !isWithin(path, scope.path)) continue;
      const depth = scope.path.split(".").length;
      if (!best || depth > best.depth) best = { depth, id: person.id, name: person.name };
    }
  }
  return best && { id: best.id, name: best.name };
}

function hasSchool(store: MockStore, node: OrgNode): boolean {
  return store.orgNodes.some((other) => other.kind === "school" && isWithin(node.path, other.path));
}

function resolveStep(
  store: MockStore,
  step: ApprovalRuleStep,
  index: number,
  node: OrgNode,
  { module, requesterId }: RoutingRequest,
): ApprovalPreviewStep {
  const base = {
    sequence: index + 1,
    role: step.role,
    label: step.label,
    deadlineHours: step.deadlineHours,
  };
  if (step.role === "dean" && !hasSchool(store, node)) {
    return { ...base, person: null, state: "skipped", reason: NO_DEAN_REASON };
  }
  // Nobody supervises a Unit Manager, so this step is skipped even when a Supervisor exists (docs/DECISIONS.md).
  if (module === "leave" && step.role === "supervisor" && findApprover(store, "unit_manager", node.path)?.id === requesterId) {
    return { ...base, person: null, state: "skipped", reason: MANAGER_LEAVE_REASON };
  }
  const person = findApprover(store, step.role, node.path);
  if (!person) {
    return { ...base, person: null, state: "unassigned", reason: `No ${step.label} is assigned` };
  }
  if (person.id === requesterId) {
    // The step names nobody: the requester is not their own approver.
    return { ...base, person: null, state: "skipped", reason: OWN_REQUEST_REASON };
  }
  return { ...base, person, state: "waiting", reason: null };
}

/** Null when no rule covers the request. */
export function previewRoute(store: MockStore, request: RoutingRequest): ApprovalPreview | null {
  const node = findNode(store, request.orgNodeId);
  const rule = findRule(store, request);
  if (!node || !rule) return null;

  const steps = rule.steps.map((step, index) =>
    resolveStep(store, step, index, node, request),
  );
  const fallback = store.fallbackApprovers[request.module];
  if (fallback && steps.every((step) => step.state === "skipped")) {
    const extra = resolveStep(store, fallback, steps.length, node, request);
    steps.push(extra.state === "waiting" ? { ...extra, reason: FALLBACK_REASON } : extra);
  }
  const missing = steps.find((step) => step.state === "unassigned");
  const hasApprover = steps.some((step) => step.state === "waiting");
  // Never let a request through unapproved because every step was skipped.
  const problem = missing
    ? `${missing.reason} for ${node.name}. Ask BIG ICT to assign one.`
    : hasApprover
      ? null
      : "Nobody is left to approve this request. Ask BIG ICT to add an approver.";
  return { ruleId: rule.id, steps, canSubmit: problem === null, problem };
}
