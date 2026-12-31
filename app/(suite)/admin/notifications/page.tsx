import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Prefetched } from "@/components/shared/prefetched";
import { DetailSkeleton, NoPermission } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { getSession } from "@/lib/session/server";
import { EventsForm } from "./events-form";

export const metadata: Metadata = { title: "Notification events" };

type Props = PageProps<"/admin/notifications">;

export default function NotificationEventsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoadedEvents searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadedEvents({ searchParams }: Pick<Props, "searchParams">) {
  const session = await getSession();
  if (!session?.can("system.settings.view")) {
    return (
      <>
        <h1 className="sr-only">Notification events</h1>
        <NoPermission />
      </>
    );
  }
  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="Notification events" description="Choose which events notify people. Each one shows in BIG-EMS and goes to everyone's email. SMS goes only to people who asked for it." />
      <Prefetched searchParams={await searchParams} load={(client, api) => [client.prefetchQuery(queries.notificationSettings(api))]}>
        <EventsForm />
      </Prefetched>
    </div>
  );
}
