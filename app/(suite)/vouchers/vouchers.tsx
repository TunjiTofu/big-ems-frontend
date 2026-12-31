"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { DataColumn } from "@/components/shared/data-table";
import { DateField } from "@/components/shared/date-range-picker";
import { FilterRow, FilterSelect } from "@/components/shared/list-filters";
import { Money } from "@/components/shared/money";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/relative-time";
import { STATUSES } from "@/components/shared/status";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import type { VoucherItem } from "@/lib/api/types";
import { type VoucherQuery, listVouchers } from "@/lib/api/vouchers";
import { formatDate, formatDateRange } from "@/lib/format";
import { CENTRAL_ACCOUNT, GROUPS, GROUP_IDS } from "@/modules/vouchers/rules";
import { readListAddress } from "./address";
import { Reports } from "./reports";

const PAYERS = { department: "The department", central: CENTRAL_ACCOUNT };

export function Vouchers() {
  const { can } = useSession();
  const { params, page, update, addressOf } = useListParams();
  const { isReports, group, ...filters } = readListAddress(params, can);
  const { department, payer, from, to } = filters;
  const vouchers = useQuery({ ...queries.vouchers({ group, department, payer, from, to, page }), placeholderData: keepPreviousData });
  const draft = useQuery({ ...queries.draft("voucher"), enabled: can("voucher.create") }).data?.data;
  const counts = vouchers.data?.meta.counts;
  const addressFor = (value: string) => ({ tab: value === "reports" ? "reports" : null, group: value === "reports" || value === "all" ? null : value, report: null });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Guest vouchers" primaryAction={can("voucher.create") && <Link href="/vouchers/new" className={buttonVariants()}>New voucher</Link>} />
      {draft && !isReports && (
        <Notice tone="info">
          <Link href="/vouchers/new" className="font-medium text-primary hover:underline">Go on with your unfinished voucher</Link>, saved <RelativeTime value={draft.savedAt} />.
        </Notice>
      )}
      <StatusTabs
        label="Guest vouchers"
        value={isReports ? "reports" : group}
        hrefFor={(value) => addressOf(addressFor(value))}
        onChange={(value) => update(addressFor(value))}
        tabs={[...GROUP_IDS.map((value) => ({ value: value as string, label: GROUPS[value].label, count: counts?.[value] })), ...(can("voucher.view") ? [{ value: "reports", label: "Reports" }] : [])]}
      />
      {isReports ? (
        <Reports />
      ) : (
        <>
          <FilterRow>
            <FilterSelect label="Department" value={department ?? ""} options={[{ value: "", label: "All departments" }, ...(vouchers.data?.meta.departments ?? []).map(({ id, name }) => ({ value: id, label: name }))]} onChange={(value) => update({ department: value })} />
            <FilterSelect label="Payer" value={payer ?? ""} options={[{ value: "", label: "Any payer" }, ...Object.entries(PAYERS).map(([value, label]) => ({ value, label }))]} onChange={(value) => update({ payer: value })} />
            <div className="max-sm:col-span-2 sm:w-48"><DateField label="Stays from" value={from ?? null} max={to} onChange={(date) => update({ from: date })} /></div>
            <div className="max-sm:col-span-2 sm:w-48"><DateField label="Stays until" value={to ?? null} min={from} onChange={(date) => update({ to: date })} /></div>
          </FilterRow>
          <VoucherTable query={{ group, department, payer, from, to }} label="Guest vouchers" file="guest-vouchers" empty="There are no guest vouchers yet." departments={vouchers.data?.meta.departments} />
        </>
      )}
    </div>
  );
}

function Turn({ item }: { item: VoucherItem }) {
  const { me } = useSession();
  return <StatusBadge status={item.status} isYourTurn={item.steps.some((step) => step.state === "current" && step.person?.id === me.id)} />;
}
const COLUMNS: DataColumn<VoucherItem>[] = [
  { id: "id", header: "Voucher", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "guest", header: "Guest", cell: (item) => item.guests.join(", ") },
  { id: "dates", header: "Dates", cell: (item) => <Whole>{formatDateRange(item.dates!.start, item.dates!.end)}</Whole> },
  { id: "amount", header: "Grand total", align: "right", cell: (item) => <Money value={item.amount ?? 0} /> },
  { id: "status", header: "Status", cell: (item) => <Turn item={item} /> },
  { id: "department", header: "Department", cell: (item) => item.department },
  { id: "payer", header: "Payer", cell: (item) => item.payer },
];

type TableProps = { query: Omit<VoucherQuery, "page" | "perPage">; label: string; file: string; empty: string; departments?: { id: string; name: string }[] };
/** Also the report of cancelled and expired vouchers. */
export function VoucherTable({ query, label, file, empty, departments }: TableProps) {
  const { page } = useListParams();
  const vouchers = useQuery({ ...queries.vouchers({ ...query, page }), placeholderData: keepPreviousData });
  const { group, department, payer, from, to } = query;
  return (
    <UnitTable
      permission="voucher.view" label={label} columns={COLUMNS} query={vouchers} rowId={(item) => item.id} rowHref={(item) => `/vouchers/${item.id}`} orgNodeId={undefined} empty={empty}
      filters={[group && group !== "all" && group !== "ended" && `Status: ${GROUPS[group].label}`, department && `Department: ${departments?.find(({ id }) => id === department)?.name ?? "chosen department"}`, payer && `Payer: ${PAYERS[payer]}`, from && `From ${formatDate(from)}`, to && `Until ${formatDate(to)}`]}
      clear={{ group: null, department: null, payer: null, from: null, to: null }}
      exportAs={{
        file, headers: ["Voucher", "Guests", "Department", "Payer", "Check-in", "Check-out", "Grand total (naira)", "Used (naira)", "Status"],
        load: (next) => listVouchers({ ...query, page: next, perPage: 100 }),
        row: (item) => [item.id, item.guests.join(", "), item.department, item.payer, item.dates!.start, item.dates!.end, (item.amount ?? 0) / 100, item.charged / 100, STATUSES[item.status].label],
      }}
    />
  );
}
