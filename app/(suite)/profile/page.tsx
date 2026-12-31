import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Prefetched } from "@/components/shared/prefetched";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { getSession } from "@/lib/session/server";
import { approvalTypes } from "@/modules/registry";
import { AssignDeputies, MyDeputy } from "./delegation";
import { MyRecord } from "./my-record";
import { NotificationChoice } from "./notification-choice";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage({ searchParams }: PageProps<"/profile">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoadedProfile searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadedProfile({ searchParams }: Pick<PageProps<"/profile">, "searchParams">) {
  const session = await getSession();
  const isManager = session?.can("delegation.manage") ?? false;
  const isApprover = approvalTypes().some((type) => session?.can(type.permission));
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="Profile" />
      <Prefetched
        searchParams={await searchParams}
        load={(client, api) => [
          client.prefetchQuery(queries.corrections(api)),
          ...(session?.me.staffNo ? [client.prefetchQuery(queries.staffMember(session.me.id, api))] : []),
          client.prefetchQuery(queries.notificationPreferences(api)),
          ...(isManager ? [client.prefetchQuery(queries.delegations(api))] : isApprover ? [client.prefetchQuery(queries.myDelegations(api))] : []),
        ]}
      >
        <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-2">
          <MyRecord />
          <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
            {isManager ? <AssignDeputies /> : isApprover && <MyDeputy />}
            <NotificationChoice />
          </div>
        </div>
      </Prefetched>
    </div>
  );
}
