"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DataColumn } from "@/components/shared/data-table";
import { FilterRow, FilterSelect } from "@/components/shared/list-filters";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusTabs } from "@/components/shared/status-tabs";
import { UnitTable, Whole } from "@/components/shared/unit-table";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import type { VoucherItem } from "@/lib/api/types";
import { listSettlement } from "@/lib/api/vouchers";
import { formatDate } from "@/lib/format";
import { plural } from "@/modules/vouchers/rules";
import { readSettlementTab } from "../address";

const BASE: DataColumn<VoucherItem>[] = [
  { id: "id", header: "Voucher", cell: (item) => <Whole>{item.id}</Whole> },
  { id: "payer", header: "Payer", cell: (item) => item.payer },
  { id: "bill", header: "Bill", align: "right", cell: (item) => <Money value={item.charged} /> },
  { id: "left", header: "Checked out", cell: (item) => <Whole>{formatDate(item.stay!.checkedOutOn!)}</Whole> },
  { id: "guest", header: "Guest", cell: (item) => item.guests.join(", ") },
];
const COLUMNS = {
  waiting: [...BASE, { id: "department", header: "Department", cell: (item: VoucherItem) => item.department }],
  settled: [...BASE, { id: "paid", header: "Paid on", cell: (item: VoucherItem) => <Whole>{formatDate(item.settlement!.on)}</Whole> }, { id: "reference", header: "Payment reference", cell: (item: VoucherItem) => item.settlement!.reference }],
};

/** Bills by payer. Opening one shows what was used, and records its payment. */
export function Settlement() {
  const { params, page, update, addressOf } = useListParams();
  const tab = readSettlementTab(params);
  const payer = params.get("payer") ?? undefined;
  const bills = useQuery({ ...queries.settlementList({ tab, payer, page }), placeholderData: keepPreviousData });
  const { counts, payers = [] } = bills.data?.meta ?? {};
  const addressFor = (value: string) => ({ tab: value === "waiting" ? null : value, payer: null });
  const payerName = payers.find((candidate) => candidate.payer === payer)?.name;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Voucher settlement" description="Open a bill to check it and record its payment. BIG-EMS does not move money." />
      <StatusTabs
        label="Bills" value={tab} hrefFor={(value) => addressOf(addressFor(value))} onChange={(value) => update(addressFor(value))}
        tabs={[{ value: "waiting", label: "To settle", count: counts?.waiting, isYourTurn: true }, { value: "settled", label: "Settled", count: counts?.settled }]}
      />
      {tab === "waiting" && payers.length > 0 && (
        <SectionCard title="Owed by payer">
          <ul className="divide-y">
            {payers.map((total) => (
              <li key={total.payer} className="flex justify-between gap-4 py-2 first:pt-0 last:pb-0">
                <span className="min-w-0">{total.name}<span className="type-small block text-muted-foreground tabular-nums">{plural(total.bills, "bill")}, oldest {formatDate(total.oldest)}</span></span>
                <Money value={total.amount} className="font-semibold" />
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      {tab === "waiting" && (payers.length > 1 || payer) && (
        <FilterRow>
          <div className="col-span-2 sm:**:data-[slot=input-group]:w-80"><FilterSelect label="Payer" value={payer ?? ""} options={[{ value: "", label: "All payers" }, ...payers.map((total) => ({ value: total.payer, label: total.name }))]} onChange={(value) => update({ payer: value })} /></div>
        </FilterRow>
      )}
      <UnitTable
        permission="voucher.settle" label={tab === "waiting" ? "Bills to settle" : "Settled bills"} columns={COLUMNS[tab]} query={bills} rowId={(item) => item.id} rowHref={(item) => `/vouchers/${item.id}`} orgNodeId={undefined}
        empty={tab === "waiting" ? "Every bill is settled." : "No bill has been settled yet."} filters={[payer && `Payer: ${payerName ?? "chosen payer"}`]} clear={{ payer: null }}
        exportAs={{
          file: `voucher-bills-${tab}`, headers: ["Voucher", "Payer", "Department", "Guests", "Checked out", "Bill (naira)", "Paid on", "Payment reference"], load: (next) => listSettlement({ tab, payer, page: next, perPage: 100 }),
          row: (item) => [item.id, item.payer, item.department, item.guests.join(", "), item.stay!.checkedOutOn, item.charged / 100, item.settlement?.on ?? null, item.settlement?.reference ?? null],
        }}
      />
    </div>
  );
}
