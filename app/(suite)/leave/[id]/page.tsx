import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { LeaveDetail } from "./leave-detail";

export async function generateMetadata({ params }: PageProps<"/leave/[id]">): Promise<Metadata> {
  return { title: `Leave request ${decodeURIComponent((await params).id)}` };
}

export default function LeavePage({ params, searchParams }: PageProps<"/leave/[id]">) {
  return (
    <Screen title="Leave request" params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.approval(context.params.id, api))]}>
      {({ params: { id } }) => <LeaveDetail id={id} />}
    </Screen>
  );
}
