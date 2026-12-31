import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { TYPE_IDS } from "@/modules/requisitions/rules";
import { NewRequisition } from "../requisition-form";

export const metadata: Metadata = { title: "New requisition" };

export default function NewRequisitionPage({ searchParams }: PageProps<"/requisitions/new">) {
  return (
    <Screen
      title="New requisition"
      permissions={["requisition.create"]}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={6} />}
      load={(client, api, { search }) => {
        const typeId = TYPE_IDS.find((id) => id === search.get("type"));
        return [
          client.prefetchQuery(queries.requisitionForm(undefined, api)),
          typeId ? client.prefetchQuery(queries.draft(`requisition-${typeId}`, api)) : client.prefetchQuery(queries.requisitionDrafts(api)),
        ];
      }}
    >
      <NewRequisition />
    </Screen>
  );
}
