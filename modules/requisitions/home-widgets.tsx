"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { formatNumber } from "@/lib/format";

const ROWS = [["release", "To release"], ["review", "Receipts to check"], ["overdue", "Overdue"]] as const;

/** For Group Finance: these wait on them, but are not approvals, so the inbox does not show them. */
export function CashAdvancesWidget() {
  const advances = useQuery(queries.advances({ tab: "release", page: 1 }));
  return (
    <SectionCard title="Cash advances" padded={false} link={{ label: "All advances", href: "/requisitions/advances?tab=all" }}>
      <QueryView query={advances} skeleton={<Skeleton className="m-4 h-24" />}>
        {({ meta }) => (
          <ul className="divide-y border-t">
            {ROWS.map(([tab, label]) => (
              <li key={tab} className="last:*:rounded-b-lg">
                <Link href={`/requisitions/advances?tab=${tab}`} className="flex min-h-11 items-center justify-between gap-3 px-4 text-primary -outline-offset-2 hover:bg-accent focus-visible:outline-2 sm:px-5">
                  {label} <strong className="tabular-nums">{formatNumber(meta.counts[tab])}</strong>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </SectionCard>
  );
}
