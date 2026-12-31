import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { ChangeForm } from "./change-form";

export const metadata: Metadata = { title: "Change employment" };

export default function ChangeEmploymentPage({ params, searchParams }: PageProps<"/staff/[id]/change">) {
  return (
    <Screen
      title="Change employment"
      permissions={["staff.edit"]}
      params={params}
      searchParams={searchParams}
      skeleton={<FormSkeleton />}
      load={(client, api, context) => [client.prefetchQuery(queries.staffMember(context.params.id, api)), client.prefetchQuery(queries.staffForm(api)), client.prefetchQuery(queries.orgNodes(api))]}
    >
      {({ params: { id } }) => <ChangeForm id={id} />}
    </Screen>
  );
}
