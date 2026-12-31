"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { RequestRowsSkeleton } from "@/components/approvals/request-row";
import { SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState, Skeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import { todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { Balances } from "@/modules/leave/balances";
import { LeaveRow } from "@/modules/leave/leave-row";

export function MyLeave() {
  const { page, update } = useListParams();
  const requests = useQuery({ ...queries.leaveRequests({ page }), placeholderData: keepPreviousData });
  const balances = useQuery(queries.leaveBalances());
  const calendar = useQuery(queries.calendarSettings());
  const draft = useQuery(queries.draft("leave")).data?.data;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="My leave" primaryAction={<Link href="/leave/new" className={buttonVariants()}>Request leave</Link>} />
      <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6 lg:order-2">
          <SectionCard title="Balances">
            <QueryView query={balances} skeleton={<Skeleton className="h-40" />}>
              {({ data }) => <Balances balances={data} emptyText="No leave balance has been set for you. Ask Group HR." />}
            </QueryView>
          </SectionCard>
          <SectionCard title="Upcoming public holidays">
            <QueryView query={calendar} skeleton={<Skeleton className="h-24" />}>
              {({ data }) => <Holidays holidays={data.publicHolidays.value} sample={data.publicHolidays.sample} />}
            </QueryView>
          </SectionCard>
        </div>
        <div className="min-w-0 lg:col-span-2">
          <SectionCard title="My requests" padded={false}>
            <QueryView query={requests} skeleton={<RequestRowsSkeleton />}>
              {({ data, meta }) =>
                data.length === 0 && !draft ? (
                  <EmptyState action={{ label: "Request leave", href: "/leave/new" }}>You have not asked for leave yet.</EmptyState>
                ) : (
                  <>
                    <ul className="divide-y border-t">
                      {draft && page === 1 && (
                        <li className="relative flex flex-col gap-1 px-4 py-3 hover:bg-accent/60 sm:px-5">
                          <Link href="/leave/new" className="w-fit font-medium text-primary after:absolute after:inset-0">Unfinished leave request</Link>
                          <div className="type-small flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                            <StatusBadge status="draft" /> <span>Saved <RelativeTime value={draft.savedAt} /></span>
                          </div>
                        </li>
                      )}
                      {data.map((item) => <li key={item.id} className="last:*:rounded-b-lg"><LeaveRow item={item} /></li>)}
                    </ul>
                    {meta.total > meta.perPage && <div className="border-t p-4"><Pagination meta={meta} onPageChange={(next) => update({ page: next > 1 ? next : null })} /></div>}
                  </>
                )
              }
            </QueryView>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

function Holidays({ holidays, sample }: { holidays: { date: string; name: string }[]; sample: boolean }) {
  const today = todayInLagos();
  const coming = holidays.filter((holiday) => holiday.date >= today).slice(0, 5);
  if (coming.length === 0) return <p>No public holidays are set. Group HR adds them.</p>;
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y">
        {coming.map((holiday) => (
          <li key={holiday.date} className="flex flex-wrap justify-between gap-x-4 py-2 first:pt-0">
            <span>{holiday.name}</span>
            <span className="text-muted-foreground tabular-nums">{formatDate(holiday.date)}</span>
          </li>
        ))}
      </ul>
      {sample && <p className="type-small flex items-center gap-2 text-muted-foreground"><SampleTag /> Until Group HR confirms the dates.</p>}
    </div>
  );
}
