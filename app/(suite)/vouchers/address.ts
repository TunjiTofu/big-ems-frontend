import type { VoucherGroup, VoucherPayer } from "@/lib/api/types";
import { isCalendarDate } from "@/lib/dates";
import type { Can } from "@/lib/permissions";
import { GROUP_IDS } from "@/modules/vouchers/rules";

export const REPORTS = {
  department: "Spend by department", guest: "Spend by guest", month: "Spend by month", comparison: "Approved and used", waiting: "Waiting by signatory", owed: "Owed by payer", prices: "Price changes", ended: "Cancelled and expired",
} as const;
export type Report = keyof typeof REPORTS;
export const reportsFor = (can: Can) => (Object.keys(REPORTS) as Report[]).filter((report) => report !== "prices" || can("voucher.price.view"));

const oneOf = <T extends string>(values: readonly T[], value: string | null) => values.find((candidate) => candidate === value);
const dateIn = (params: URLSearchParams, name: string) => { const value = params.get(name); return value && isCalendarDate(value) ? value : undefined; };

/** `?group=checked_in&payer=central&from=2027-01-01`, `?tab=reports&report=owed`. */
export function readListAddress(params: URLSearchParams, can: Can) {
  return {
    isReports: params.get("tab") === "reports" && can("voucher.view"),
    group: oneOf(GROUP_IDS, params.get("group")) ?? ("all" satisfies VoucherGroup),
    department: params.get("department") ?? undefined,
    payer: oneOf(["department", "central"] satisfies VoucherPayer[], params.get("payer")),
    from: dateIn(params, "from"),
    to: dateIn(params, "to"),
    report: oneOf(reportsFor(can), params.get("report")) ?? "department",
  };
}
export const readSettlementTab = (params: URLSearchParams) => (params.get("tab") === "settled" ? "settled" : "waiting");
