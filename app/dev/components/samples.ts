/** Invented records for the gallery only. */
import type { PersonOption } from "@/components/shared/person-picker";
import type { Status } from "@/components/shared/status";
import type { ApprovalStep, OrgNode } from "@/lib/api/types";

export const ME = "me";
const HOUR = 3_600_000;

export function sampleTrails(now: Date) {
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR).toISOString();
  const step = (id: string, role: string, name: string | null, rest: Partial<ApprovalStep>): ApprovalStep => ({
    id, role, person: name ? { id, name } : null, state: "waiting", actedAt: null, comment: null, reason: null,
    signedFor: null, waitingSince: null, deadlineAt: null, ...rest,
  });
  const submitted = step("s", "Submitted", "Ifeoma Jolaoluwemi", { state: "done", actedAt: hoursAgo(75) });
  const supervisor = step("a", "Supervisor", "Halima Ibekwusi", { state: "done", actedAt: hoursAgo(50), comment: "Cover is arranged." });
  return {
    yourTurn: [
      submitted,
      supervisor,
      step(ME, "Unit Manager", "Gbenga Garbaniyo", { state: "current", waitingSince: hoursAgo(20), deadlineAt: hoursAgo(-28) }),
      step("c", "Group HR", "Babajide Bamidorofe", {}),
    ],
    overdue: [
      submitted,
      step("a", "Unit Manager", null, { state: "skipped", reason: "Skipped: requester cannot approve their own request" }),
      step("b", "Group Finance", "Chiamaka Chukwuvale", { state: "current", waitingSince: hoursAgo(72), deadlineAt: hoursAgo(24) }),
      step("c", "Group MD", "Adaora Adekorinwa", {}),
    ],
    returned: [
      submitted,
      step("a", "Unit Manager", "Halima Ibekwusi", { state: "done", actedAt: hoursAgo(30), signedFor: "Gbenga Garbaniyo" }),
      step("b", "Group Finance", "Chiamaka Chukwuvale", { state: "returned", actedAt: hoursAgo(3), comment: "Please attach the quotation." }),
    ],
    declined: [
      submitted,
      step("a", "Unit Manager", "Gbenga Garbaniyo", { state: "declined", actedAt: hoursAgo(5), comment: "Not in this quarter's plan." }),
    ],
  };
}

export type SampleRow = { id: string; reference: string; requester: string; unit: string; amount: number; status: Status; isYourTurn?: boolean };
export const ROWS: SampleRow[] = [
  { id: "1", reference: "RQ-0031", requester: "Ifeoma Jolaoluwemi", unit: "Supermarket", amount: 100_001_00, status: "awaiting_approval", isYourTurn: true },
  { id: "2", reference: "RQ-0030", requester: "Oluwadarasimi-Ebunoluwakitan Chukwuemekalisia Adekorinwa-Nwachikelu", unit: "Food sales outlets", amount: 987_654_321_50, status: "awaiting_approval" },
  { id: "3", reference: "RQ-0029", requester: "Musa Madukorie", unit: "Block industry", amount: 45_000_00, status: "returned" },
  { id: "4", reference: "RQ-0028", requester: "Lola Lawanbeki", unit: "Bookshop", amount: 12_500_00, status: "fulfilled" },
  { id: "5", reference: "RQ-0027", requester: "Kelechi Kalunwere", unit: "Restaurants", amount: 310_000_00, status: "declined" },
];

export const PEOPLE: PersonOption[] = [
  { id: "1", name: "Halima Ibekwusi", staffNo: "BIG-0008", jobTitle: "Supervisor", unit: "Supermarket" },
  { id: "2", name: "Halima Ibekwusi", staffNo: "BIG-0041", jobTitle: "Attendant", unit: "Restaurants" },
  { id: "3", name: "Ifeoma Jolaoluwemi", staffNo: "BIG-0009", jobTitle: "Attendant", unit: "Supermarket" },
  { id: "4", name: "Musa Madukorie", staffNo: "BIG-0013", jobTitle: "Unit Manager", unit: "Block industry" },
];

const node = (id: string, parentId: string | null, name: string, path: string): OrgNode => ({
  id, parentId, name, path, kind: parentId === null ? "division" : parentId === "big" ? "unit" : "department", template: null, shiftBased: false,
});
export const NODES: OrgNode[] = [
  node("big", null, "Babcock Investment Group", "big"),
  node("sm", "big", "Supermarket", "big.sm"),
  node("sm-1", "sm", "Sales floor", "big.sm.sm-1"),
  node("sm-2", "sm", "Checkout", "big.sm.sm-2"),
  node("gh", "big", "Guest house", "big.gh"),
  node("gh-1", "gh", "Front desk", "big.gh.gh-1"),
  node("gh-2", "gh", "Kitchen and bar", "big.gh.gh-2"),
];
