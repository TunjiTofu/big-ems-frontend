import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestDetail } from "@/components/approvals/request-detail";
import { Prefetched } from "@/components/shared/prefetched";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";

type Props = PageProps<"/approvals/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decodeURIComponent((await params).id) };
}

/** One request on its own page, for its requester and for links from notifications. */
export default function RequestPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoadedRequest params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadedRequest({ params, searchParams }: Props) {
  const id = decodeURIComponent((await params).id);
  return (
    <Prefetched searchParams={await searchParams} load={(client, api) => [client.prefetchQuery(queries.approval(id, api))]}>
      <RequestDetail id={id} variant="page" />
    </Prefetched>
  );
}
