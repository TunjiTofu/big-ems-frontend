import { describe, expect, it } from "vitest";
import type { ApprovalRule } from "@/lib/api/types";
import { seedApprovalRules } from "@/lib/mock/seed/approval-rules";
import { checkRules, ruleProblems, ruleWeight } from "./rule-checks";

const rules = seedApprovalRules();
const rule = (id: string) => rules.find((item) => item.id === id)!;

describe("checking approval rules", () => {
  it("finds nothing wrong with the rules in use", () => expect(checkRules(rules)).toEqual([]));

  it("finds amounts that no rule covers", () => {
    const messages = (list: ApprovalRule[]) => checkRules(list).map(({ message }) => message);
    expect(messages(rules.filter(({ id }) => id !== "requisition-100k-to-1m"))).toEqual(["No rule covers requisitions from ₦100,000.01 to ₦1,000,000."]);
    expect(messages(rules.filter(({ id }) => id !== "requisition-above-1m"))).toEqual(["No rule covers requisitions of ₦1,000,000.01 and above."]);
    // A rule for one unit does not cover the others.
    expect(messages(rules.filter(({ id }) => id !== "leave-standard"))).toEqual(["No rule covers all leave requests. Some people will not be able to send theirs."]);
  });

  it("finds two rules for the same requests, and roles that nobody holds", () => {
    const copy = { ...rule("requisition-up-to-100k"), id: "copy", minAmount: 50_000_00, maxAmount: 200_000_00 };
    expect(checkRules([...rules, copy]).filter(({ kind }) => kind === "overlap").map(({ ruleIds }) => ruleIds)).toEqual([["requisition-up-to-100k", "copy"], ["requisition-100k-to-1m", "copy"]]);
    expect(checkRules(rules, [{ id: "dean", hasPeople: false }]).map(({ kind }) => kind)).toEqual(["missing"]);
  });

  it("refuses a rule that cannot work", () => {
    const base = rule("requisition-up-to-100k");
    expect(ruleProblems({ ...base, minAmount: 500, maxAmount: 100 }, [])).toEqual({ maxAmount: "Enter ₦5 or more." });
    expect(ruleProblems({ ...base, steps: [] }, [])).toEqual({ steps: "Add at least one approver." });
    expect(ruleProblems({ ...base, steps: [base.steps[0], base.steps[0]] }, []).steps).toMatch(/twice/);
    expect(ruleProblems({ ...base, id: "new" }, rules).form).toMatch(/already covers/);
    expect(ruleProblems(base, rules)).toEqual({});
  });

  it("puts the most exact rule first", () => {
    const depth = () => 2;
    expect(ruleWeight(rule("leave-guest-house-short-casual"), depth)).toBeGreaterThan(ruleWeight(rule("leave-standard"), depth));
    expect(ruleWeight(rule("requisition-block-raw-materials"), depth)).toBeGreaterThan(ruleWeight(rule("requisition-up-to-100k"), depth));
  });
});
