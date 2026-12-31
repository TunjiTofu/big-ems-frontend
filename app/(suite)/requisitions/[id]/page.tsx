import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { RequisitionDetail } from "./requisition-detail";

export async function generateMetadata({ params }: PageProps<"/requisitions/[id]">): Promise<Metadata> {
  return { title: `Requisition ${decodeURIComponent((await params).id)}` };
}

export default function RequisitionPage({ params, searchParams }: PageProps<"/requisitions/[id]">) {
  return (
    <Screen title="Requisition" params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.approval(context.params.id, api))]}>
      {({ params: { id } }) => <RequisitionDetail id={id} />}
    </Screen>
  );
}
