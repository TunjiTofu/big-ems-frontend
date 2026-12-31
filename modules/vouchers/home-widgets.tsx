"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Money } from "@/components/shared/money";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { formatNumber } from "@/lib/format";

export function AwaitingSettlementWidget() {
  const settlement = useQuery(queries.settlement());
  return (
    <SectionCard title="Vouchers to settle" link={{ label: "Settlement", href: "/vouchers/settlement" }}>
      <QueryView query={settlement} skeleton={<Skeleton className="h-16" />}>
        {({ data }) =>
          data.count === 0 ? (
            <p>No vouchers are awaiting settlement.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <p>
                <strong className="type-page-title text-navy">{formatNumber(data.count)}</strong> {data.count === 1 ? "voucher" : "vouchers"}, <Money value={data.total} /> in all
              </p>
              <ul className="divide-y">
                {data.oldest.map((bill) => (
                  <li key={bill.id} className="relative flex flex-wrap justify-between gap-x-4 py-2 hover:bg-accent/60">
                    <span className="min-w-0"><Link href={`/vouchers/${bill.id}`} prefetch={false} className="block w-fit text-primary tabular-nums after:absolute after:inset-0">{bill.id}</Link><span className="type-small block text-muted-foreground">{bill.payer}</span></span>
                    <Money value={bill.amount} />
                  </li>
                ))}
              </ul>
            </div>
          )
        }
      </QueryView>
    </SectionCard>
  );
}
