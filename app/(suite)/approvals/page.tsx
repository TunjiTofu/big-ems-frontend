import type { Metadata } from "next";
import { Suspense } from "react";
import { Prefetched } from "@/components/shared/prefetched";
import { DetailSkeleton } from "@/components/shared/states";
import { queries, readInboxAddress } from "@/lib/api/queries";
import { getUnitId } from "@/lib/session/server";
import { Inbox } from "./inbox";

export const metadata: Metadata = { title: "Approvals" };

export default function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoadedInbox searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadedInbox({ searchParams }: Pick<PageProps<"/approvals">, "searchParams">) {
  const search = await searchParams;
  const params = new URLSearchParams(Object.entries(search).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])));
  const query = readInboxAddress(params, await getUnitId());
  const id = params.get("item");
  return (
    <Prefetched
      searchParams={search}
      load={(client, api) => [client.prefetchQuery(queries.inbox(query, api)), ...(id ? [client.prefetchQuery(queries.approval(id, api))] : [])]}
    >
      <Inbox />
    </Prefetched>
  );
}
