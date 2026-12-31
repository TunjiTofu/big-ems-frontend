import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { ExitForm } from "./exit-form";

export const metadata: Metadata = { title: "End employment" };

export default function ExitPage({ params, searchParams }: PageProps<"/staff/[id]/exit">) {
  return (
    <Screen
      title="End employment"
      permissions={["staff.edit"]}
      params={params}
      searchParams={searchParams}
      skeleton={<FormSkeleton />}
      load={(client, api, context) => [client.prefetchQuery(queries.staffMember(context.params.id, api)), client.prefetchQuery(queries.exitInfo(context.params.id, api))]}
    >
      {({ params: { id } }) => <ExitForm id={id} />}
    </Screen>
  );
}
