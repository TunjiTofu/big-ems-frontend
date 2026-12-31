import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { EditRequisition } from "../../requisition-form";

export const metadata: Metadata = { title: "Change requisition" };

export default function EditRequisitionPage({ params, searchParams }: PageProps<"/requisitions/[id]/edit">) {
  return (
    <Screen
      title="Change requisition"
      permissions={["requisition.edit"]}
      params={params}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={6} />}
      load={(client, api, { params: { id } }) => [
        client.prefetchQuery(queries.requisitionForm(id, api)), client.prefetchQuery(queries.approval(id, api)), client.prefetchQuery(queries.draft(`requisition-${id}`, api)),
      ]}
    >
      {({ params: { id } }) => <EditRequisition id={id} />}
    </Screen>
  );
}
