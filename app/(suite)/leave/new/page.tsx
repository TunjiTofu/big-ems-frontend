import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { LeaveForm } from "../leave-form";

export const metadata: Metadata = { title: "Request leave" };

export default function NewLeavePage({ searchParams }: PageProps<"/leave/new">) {
  return (
    <Screen
      title="Request leave"
      permissions={["leave.create"]}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={6} />}
      load={(client, api) => [client.prefetchQuery(queries.leaveForm(undefined, api)), client.prefetchQuery(queries.draft("leave", api))]}
    >
      <LeaveForm />
    </Screen>
  );
}
