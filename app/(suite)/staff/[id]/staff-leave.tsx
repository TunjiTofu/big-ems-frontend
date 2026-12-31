"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pagination } from "@/components/shared/pagination";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { Balances } from "@/modules/leave/balances";
import { LeaveRow } from "@/modules/leave/leave-row";

export function StaffLeave({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const leave = useQuery({ ...queries.staffLeave(id, page), placeholderData: keepPreviousData });
  return (
    <QueryView query={leave} skeleton={<DetailSkeleton />}>
      {({ data, meta }) => (
        <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
          <div className="min-w-0 lg:order-2"><SectionCard title="Balances"><Balances balances={data.balances} emptyText="No leave balance has been set." /></SectionCard></div>
          <div className="min-w-0 lg:col-span-2">
            <SectionCard title="Leave requests" padded={false}>
              {data.requests.length === 0 ? (
                <p className="px-4 pb-4 sm:px-5 sm:pb-5">No leave requests yet.</p>
              ) : (
                <ul className="divide-y border-t">{data.requests.map((item) => <li key={item.id} className="last:*:rounded-b-lg"><LeaveRow item={item} /></li>)}</ul>
              )}
              {meta.total > meta.perPage && <div className="border-t p-4"><Pagination meta={meta} onPageChange={setPage} /></div>}
            </SectionCard>
          </div>
        </div>
      )}
    </QueryView>
  );
}
