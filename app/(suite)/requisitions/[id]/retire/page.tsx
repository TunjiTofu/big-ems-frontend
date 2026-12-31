import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { RetireForm } from "./retire-form";

export const metadata: Metadata = { title: "Retire a cash advance" };

export default function RetirePage({ params, searchParams }: PageProps<"/requisitions/[id]/retire">) {
  return (
    <Screen
      title="Retire a cash advance"
      permissions={["requisition.create"]}
      params={params}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={4} />}
      load={(client, api, { params: { id } }) => [client.prefetchQuery(queries.approval(id, api)), client.prefetchQuery(queries.draft(`retire-${id}`, api))]}
    >
      {({ params: { id } }) => <RetireForm id={id} />}
    </Screen>
  );
}
