import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { LeaveForm } from "../../leave-form";

export const metadata: Metadata = { title: "Change leave request" };

export default function EditLeavePage({ params, searchParams }: PageProps<"/leave/[id]/edit">) {
  return (
    <Screen
      title="Change leave request"
      permissions={["leave.edit"]}
      params={params}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={6} />}
      load={(client, api, { params: { id } }) => [
        client.prefetchQuery(queries.leaveForm(id, api)), client.prefetchQuery(queries.approval(id, api)), client.prefetchQuery(queries.draft(`leave-${id}`, api)),
      ]}
    >
      {({ params: { id } }) => <LeaveForm requestId={id} />}
    </Screen>
  );
}
