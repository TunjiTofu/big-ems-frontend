import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { NewStaffForm } from "./new-staff-form";

export const metadata: Metadata = { title: "Add staff member" };

export default function NewStaffPage({ searchParams }: PageProps<"/staff/new">) {
  return (
    <Screen
      title="Add staff member"
      permissions={["staff.create"]}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={8} />}
      load={(client, api) => [client.prefetchQuery(queries.staffForm(api)), client.prefetchQuery(queries.orgNodes(api)), client.prefetchQuery(queries.draft("staff", api))]}
    >
      <NewStaffForm />
    </Screen>
  );
}
