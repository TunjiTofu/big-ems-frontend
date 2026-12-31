import type { Metadata } from "next";
import { Suspense } from "react";
import { Prefetched } from "@/components/shared/prefetched";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { NotificationList } from "./notification-list";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoadedList searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadedList({ searchParams }: Pick<PageProps<"/notifications">, "searchParams">) {
  const search = await searchParams;
  const page = Number(search.page);
  return (
    <Prefetched searchParams={search} load={(client, api) => [client.prefetchQuery(queries.notifications(Number.isInteger(page) && page > 0 ? page : 1, api))]}>
      <NotificationList />
    </Prefetched>
  );
}
