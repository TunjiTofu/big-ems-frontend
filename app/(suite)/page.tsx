import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Prefetched } from "@/components/shared/prefetched";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { todayInLagos } from "@/lib/dates";
import { getSession, getUnitId } from "@/lib/session/server";
import { isSignatoryOnly } from "@/modules/registry";
import { HomeSections } from "./home-sections";

export const metadata: Metadata = { title: "Home" };

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoadedHome searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadedHome({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const session = await getSession();
  if (session && isSignatoryOnly(session.can)) redirect("/approvals");
  const unitId = await getUnitId();
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="Home" />
      <Prefetched
        searchParams={await searchParams}
        // Widgets load what is missing here themselves, so a new module needs no change to this list.
        load={(client, api) => {
          const can = session?.can ?? (() => false);
          return [
            client.prefetchQuery(queries.inbox({ tab: "waiting", page: 1 }, api)),
            client.prefetchQuery(queries.myRequests(api)),
            client.prefetchQuery(queries.notices(api)),
            ...(can("leave.create") ? [client.prefetchQuery(queries.leaveBalances(api))] : []),
            ...(can("leave.view") ? [client.prefetchQuery(queries.awayThisWeek(todayInLagos(), unitId, api))] : []),
            ...(can("appraisal.own") ? [client.prefetchQuery(queries.myAppraisals(api))] : []),
            ...(can("appraisal.review") || can("appraisal.view") ? [client.prefetchQuery(queries.overdueAppraisals(unitId, api))] : []),
            ...(can("requisition.advances.manage") ? [client.prefetchQuery(queries.advances({ tab: "release", page: 1 }, api))] : []),
            ...(can("voucher.settle") ? [client.prefetchQuery(queries.settlement(api))] : []),
          ];
        }}
      >
        <HomeSections />
      </Prefetched>
    </div>
  );
}
