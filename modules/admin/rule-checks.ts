import type { ApprovalModule, ApprovalRule, OrgNode, RuleInput, RuleWarning } from "@/lib/api/types";
import { formatMoney } from "@/lib/format";

export const REQUEST_NAMES: Record<ApprovalModule, { one: string; many: string }> = {
  leave: { one: "Leave", many: "leave requests" },
  requisition: { one: "Requisition", many: "requisitions" },
  voucher: { one: "Guest voucher", many: "guest vouchers" },
};

type Rule = RuleInput & { id?: string };
type Depth = (nodeId: string) => number;
export const depthIn = (nodes: readonly OrgNode[]): Depth => (nodeId) => nodes.find((node) => node.id === nodeId)?.path.split(".").length ?? 1;

/** The most exact rule wins: a closer place first, then an exact type or category, then a limit on days. */
export const ruleWeight = (rule: Rule, depth: Depth) =>
  (rule.org_node_id ? depth(rule.org_node_id) * 10 : 0) + (rule.requestType ? 2 : 0) + (rule.itemCategory ? 2 : 0) + (rule.maxDays !== null ? 1 : 0);

const from = (rule: Rule) => rule.minAmount ?? 0;
const to = (rule: Rule) => rule.maxAmount ?? Infinity;
export function rulesOverlap(a: Rule, b: Rule): boolean {
  return a.module === b.module && a.org_node_id === b.org_node_id && a.requestType === b.requestType && a.itemCategory === b.itemCategory && a.maxDays === b.maxDays && from(a) <= to(b) && from(b) <= to(a);
}

/** Requests that no rule covers, and pairs of rules that cover the same ones. */
export function checkRules(rules: readonly (Rule & Pick<ApprovalRule, "id">)[], roles: readonly { id: string; hasPeople: boolean }[] = []): RuleWarning[] {
  const warnings: RuleWarning[] = [];
  for (const type of ["leave", "requisition", "voucher"] as const) {
    const mine = rules.filter((rule) => rule.module === type);
    const names = REQUEST_NAMES[type];
    // Only rules for every unit, type and category catch whatever the others leave out.
    const general = mine.filter((rule) => !rule.org_node_id && !rule.requestType && !rule.itemCategory && rule.maxDays === null).sort((a, b) => from(a) - from(b));
    if (type !== "requisition") {
      if (general.length === 0) warnings.push({ kind: "gap", ruleIds: [], message: `No rule covers all ${names.many}. Some people will not be able to send theirs.` });
    } else {
      let next = 0;
      for (const rule of general) {
        if (from(rule) > next) warnings.push({ kind: "gap", ruleIds: [rule.id], message: `No rule covers ${names.many} from ${formatMoney(next)} to ${formatMoney(from(rule) - 1)}.` });
        next = Math.max(next, to(rule) + 1);
      }
      if (next !== Infinity) warnings.push({ kind: "gap", ruleIds: [], message: `No rule covers ${names.many} of ${formatMoney(next)} and above.` });
    }
    mine.forEach((rule, index) => {
      for (const other of mine.slice(index + 1)) if (rulesOverlap(rule, other)) warnings.push({ kind: "overlap", ruleIds: [rule.id, other.id], message: `Two rules cover the same ${names.many}. Change one of them.` });
      const empty = rule.steps.filter((step) => roles.some((role) => role.id === step.role && !role.hasPeople));
      for (const step of empty) warnings.push({ kind: "missing", ruleIds: [rule.id], message: `Nobody holds the role ${step.label}, so ${names.many} under one of the rules will stop there.` });
    });
  }
  return warnings.filter((warning, index) => warnings.findIndex((other) => other.message === warning.message && other.ruleIds.join() === warning.ruleIds.join()) === index);
}

/** The first problem per field, as the form and the API both show it. */
export function ruleProblems(rule: Rule, others: readonly Rule[]): Record<string, string> {
  const problems: Record<string, string> = {};
  if (rule.minAmount !== null && rule.maxAmount !== null && rule.maxAmount < rule.minAmount) problems.maxAmount = `Enter ${formatMoney(rule.minAmount)} or more.`;
  if (rule.steps.length === 0) problems.steps = "Add at least one approver.";
  if (new Set(rule.steps.map((step) => step.role)).size !== rule.steps.length) problems.steps = "Each role can approve once. Remove the one that is there twice.";
  if (Object.keys(problems).length === 0 && others.some((other) => other.id !== rule.id && rulesOverlap(rule, other))) problems.form = "Another rule already covers some of these requests. Change the amounts, or change the other rule.";
  return problems;
}
