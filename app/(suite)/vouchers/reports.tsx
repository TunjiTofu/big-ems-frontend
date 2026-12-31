"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DataColumn } from "@/components/shared/data-table";
import { FilterRow, FilterSelect } from "@/components/shared/list-filters";
import { Money } from "@/components/shared/money";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import type { PayerTotal, PriceChangeRow, SignatoryLoad, VoucherComparison, VoucherSpend } from "@/lib/api/types";
import { reportComparison, reportOwed, reportPriceChanges, reportVoucherSpend, reportWaiting } from "@/lib/api/vouchers";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatMonth, formatNumber } from "@/lib/format";
import { SECTION_NAMES } from "@/modules/vouchers/rules";
import { REPORTS, type Report, readListAddress, reportsFor } from "./address";
import { VoucherTable } from "./vouchers";

const shared = { permission: "voucher.view", orgNodeId: undefined } as const;

export function Reports() {
  const { can } = useSession();
  const { params, update } = useListParams();
  const { report } = readListAddress(params, can);
  return (
    <>
      <FilterRow>
        <div className="col-span-2 sm:**:data-[slot=input-group]:w-80">
          <FilterSelect label="Report" value={report} options={reportsFor(can).map((value) => ({ value, label: REPORTS[value] }))} onChange={(value) => update({ report: value === "department" ? null : value })} />
        </div>
      </FilterRow>
      {(report === "department" || report === "guest" || report === "month") && <Spend key={report} by={report} />}
      {report === "comparison" && <Comparison />}
      {report === "waiting" && <Waiting />}
      {report === "owed" && <Owed />}
      {report === "prices" && <Prices />}
      {report === "ended" && <VoucherTable query={{ group: "ended" }} label={REPORTS.ended} file="ended-vouchers" empty="No voucher was cancelled, declined or expired." />}
    </>
  );
}

const HEADERS = { department: "Department", guest: "Guest", month: "Month of check-in" };
function Spend({ by }: { by: keyof typeof HEADERS & Report }) {
  const { page } = useListParams();
  const spend = useQuery({ ...queries.voucherSpend({ by, page }), placeholderData: keepPreviousData });
  const nameOf = (row: VoucherSpend) => (by === "month" ? formatMonth(row.id) : row.name);
  const columns: DataColumn<VoucherSpend>[] = [
    { id: "name", header: HEADERS[by], cell: nameOf },
    { id: "vouchers", header: "Vouchers", align: "right", cell: (row) => formatNumber(row.vouchers) },
    { id: "nights", header: "Nights", align: "right", cell: (row) => formatNumber(row.nights) },
    { id: "approved", header: "Approved", align: "right", cell: (row) => <Money value={row.approved} /> },
    { id: "actual", header: "Used", align: "right", cell: (row) => <Money value={row.actual} /> },
  ];
  return (
    <>
      <p>Approved vouchers that are not cancelled or expired.{by === "guest" && " A voucher for several guests counts in full for each of them."}</p>
      <UnitTable
        {...shared} label={REPORTS[by]} columns={columns} query={spend} rowId={(row) => row.id} empty="No voucher has been approved yet."
        exportAs={{ file: `vouchers-by-${by}`, headers: [HEADERS[by], "Vouchers", "Nights", "Approved (naira)", "Used (naira)"], load: (next) => reportVoucherSpend({ by, page: next, perPage: 100 }), row: (row) => [nameOf(row), row.vouchers, row.nights, row.approved / 100, row.actual / 100] }}
      />
    </>
  );
}

const COMPARISON: DataColumn<VoucherComparison>[] = [
  { id: "id", header: "Voucher", cell: (row) => <Whole>{row.id}</Whole> },
  { id: "guest", header: "Guest", cell: (row) => row.guests.join(", ") },
  { id: "department", header: "Department", cell: (row) => row.department },
  { id: "left", header: "Checked out", cell: (row) => <Whole>{formatDate(row.checkedOutOn)}</Whole> },
  { id: "approved", header: "Approved", align: "right", cell: (row) => <Money value={row.approved} /> },
  { id: "actual", header: "Used", align: "right", cell: (row) => <Money value={row.actual} /> },
  { id: "difference", header: "Not used", align: "right", cell: (row) => <Money value={row.approved - row.actual} /> },
];
function Comparison() {
  const { page } = useListParams();
  const rows = useQuery({ ...queries.voucherComparison({ page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      {...shared} label={REPORTS.comparison} columns={COMPARISON} query={rows} rowId={(row) => row.id} rowHref={(row) => `/vouchers/${row.id}`} empty="No guest has checked out yet."
      exportAs={{ file: "vouchers-approved-and-used", headers: ["Voucher", "Guests", "Department", "Checked out", "Approved (naira)", "Used (naira)"], load: (next) => reportComparison({ page: next, perPage: 100 }), row: (row) => [row.id, row.guests.join(", "), row.department, row.checkedOutOn, row.approved / 100, row.actual / 100] }}
    />
  );
}

const WAITING: DataColumn<SignatoryLoad>[] = [
  { id: "name", header: "Name", cell: (row) => row.name },
  { id: "role", header: "Signs as", cell: (row) => row.role },
  { id: "vouchers", header: "Vouchers", align: "right", cell: (row) => formatNumber(row.vouchers) },
  { id: "amount", header: "Amount", align: "right", cell: (row) => <Money value={row.amount} /> },
  { id: "oldest", header: "Oldest since", cell: (row) => <Whole>{formatDate(todayInLagos(new Date(row.oldest)))}</Whole> },
];
function Waiting() {
  const { page } = useListParams();
  const rows = useQuery({ ...queries.voucherWaiting({ page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      {...shared} label={REPORTS.waiting} columns={WAITING} query={rows} rowId={(row) => row.id} empty="No voucher waits for anybody."
      exportAs={{ file: "vouchers-waiting", headers: ["Name", "Signs as", "Vouchers", "Amount (naira)", "Oldest since"], load: (next) => reportWaiting({ page: next, perPage: 100 }), row: (row) => [row.name, row.role, row.vouchers, row.amount / 100, todayInLagos(new Date(row.oldest))] }}
    />
  );
}

const OWED: DataColumn<PayerTotal>[] = [
  { id: "name", header: "Payer", cell: (row) => row.name },
  { id: "bills", header: "Bills", align: "right", cell: (row) => formatNumber(row.bills) },
  { id: "amount", header: "Owed", align: "right", cell: (row) => <Money value={row.amount} /> },
  { id: "oldest", header: "Oldest check-out", cell: (row) => <Whole>{formatDate(row.oldest)}</Whole> },
];
function Owed() {
  const { can } = useSession();
  const { page } = useListParams();
  const rows = useQuery({ ...queries.voucherOwed({ page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      {...shared} label={REPORTS.owed} columns={OWED} query={rows} rowId={(row) => row.payer} rowHref={can("voucher.settle") ? (row) => `/vouchers/settlement?payer=${encodeURIComponent(row.payer)}` : undefined} empty="Every bill is settled."
      exportAs={{ file: "vouchers-owed", headers: ["Payer", "Bills", "Owed (naira)", "Oldest check-out"], load: (next) => reportOwed({ page: next, perPage: 100 }), row: (row) => [row.name, row.bills, row.amount / 100, row.oldest] }}
    />
  );
}

const PRICES: DataColumn<PriceChangeRow>[] = [
  { id: "item", header: "Item", cell: (row) => row.item },
  { id: "section", header: "Category", cell: (row) => SECTION_NAMES[row.section] },
  { id: "previous", header: "Old price", align: "right", cell: (row) => (row.previous === null ? <span className="text-muted-foreground">None</span> : <Money value={row.previous} />) },
  { id: "price", header: "New price", align: "right", cell: (row) => <Money value={row.price} /> },
  { id: "from", header: "In force from", cell: (row) => <Whole>{formatDate(row.validFrom)}</Whole> },
  { id: "by", header: "Changed by", cell: (row) => row.changedBy },
];
function Prices() {
  const { page } = useListParams();
  const rows = useQuery({ ...queries.voucherPriceChanges({ page }), placeholderData: keepPreviousData });
  return (
    <UnitTable
      {...shared} label={REPORTS.prices} columns={PRICES} query={rows} rowId={(row) => row.id} empty="No price has been set yet."
      exportAs={{ file: "voucher-price-changes", headers: ["Item", "Category", "Old price (naira)", "New price (naira)", "In force from", "Changed by"], load: (next) => reportPriceChanges({ page: next, perPage: 100 }), row: (row) => [row.item, SECTION_NAMES[row.section], row.previous === null ? null : row.previous / 100, row.price / 100, row.validFrom, row.changedBy] }}
    />
  );
}
