import { describe, expect, it } from "vitest";
import { approvalTrailSummary } from "@/components/shared/approval-trail";
import { checkFile } from "@/components/shared/file-upload";
import { lineTotal, linesTotal } from "@/components/shared/line-items-editor";
import { toTree } from "@/components/shared/org-picker";
import type { ApprovalStep, ApprovalStepState } from "@/lib/api/types";
import { toCsv } from "@/lib/csv";
import { parseTypedDate } from "@/lib/dates";
import { formatDuration } from "@/lib/format";
import { createStore } from "@/lib/mock/store";

describe("typed dates", () => {
  it.each(["11 Jan 2027", "11 january 2027", "11/01/2027", "11-1-2027", "2027-01-11", " 11jan2027 "])("reads %j", (text) =>
    expect(parseTypedDate(text)).toBe("2027-01-11"));
  it.each(["", "tomorrow", "31/02/2027", "01/13/2027", "11 xyz 2027", "11/01/27"])("rejects %j", (text) => expect(parseTypedDate(text)).toBeNull());
});

it("formats durations in the largest whole unit", () => {
  expect(formatDuration(30_000)).toBe("less than a minute");
  expect(formatDuration(3_600_000)).toBe("1 hour");
  expect(formatDuration(50 * 3_600_000)).toBe("2 days");
});

it("writes CSV that is safe to open in Excel", () => {
  expect(toCsv(["Name", "Amount"], [['Ada "A", B', 5], ["=1+1", -5], [null, 0]])).toBe('Name,Amount\r\n"Ada ""A"", B",5\r\n\'=1+1,-5\r\n,0');
});

it("checks a file's type and size before upload", () => {
  const check = (name: string, size: number) => checkFile({ name, size }, ["pdf", "jpg"], 1);
  expect(check("scan.PDF", 10)).toBeNull();
  expect(check("app.exe", 10)).toMatch(/Choose PDF or JPG/);
  expect(check("pdf", 10)).toMatch(/not accepted/);
  expect(check("scan.pdf", 2 * 1024 * 1024)).toMatch(/2\.0 MB.*up to 1 MB/);
  expect(check("scan.pdf", 0)).toMatch(/empty/);
});

it("totals lines in kobo", () => {
  const line = (quantity: number | null, unitCost: number | null) => ({ itemId: null, id: "x", item: "", unitOfMeasure: "", quantity, unitCost });
  expect(lineTotal(line(2.5, 101))).toBe(253);
  expect(lineTotal(line(null, 100))).toBeNull();
  expect(linesTotal([line(3, 100), line(null, 100)])).toBe(300);
});

it("builds a tree from the nodes in scope", () => {
  const nodes = createStore().orgNodes.filter((node) => node.path.startsWith("big.guest-house"));
  expect(toTree(nodes).map((node) => [node.name, node.depth])).toEqual([["Guest house", 0], ["Front desk", 1], ["Housekeeping", 1], ["Kitchen and bar", 1]]);
});

describe("one-line approval trail", () => {
  const steps = (...states: ApprovalStepState[]): ApprovalStep[] =>
    (["done", ...states] as ApprovalStepState[]).map((state, index) => ({
      id: String(index), role: ["Submitted", "Supervisor", "Group Finance", "Group MD"][index], person: { id: `p${index}`, name: "Name" }, state,
      actedAt: null, comment: null, reason: null, signedFor: null, waitingSince: null, deadlineAt: null,
    }));
  it("says where the request is", () => {
    expect(approvalTrailSummary(steps("done", "current", "waiting"), "me")).toBe("Step 2 of 3 · With Group Finance");
    expect(approvalTrailSummary(steps("skipped", "current", "waiting"), "p2")).toBe("Step 2 of 3 · With you");
    expect(approvalTrailSummary(steps("done", "returned"), "me")).toBe("Returned by Group Finance");
    expect(approvalTrailSummary(steps("done", "done", "done"), "me")).toBe("All steps done");
    expect(approvalTrailSummary(steps("waiting", "waiting"), "me")).toBe("Not submitted");
  });
});
