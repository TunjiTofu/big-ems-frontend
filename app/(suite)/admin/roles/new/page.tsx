import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { NewRole } from "./new-role";

export const metadata: Metadata = { title: "Add a role" };

export default function NewRolePage({ searchParams }: PageProps<"/admin/roles/new">) {
  return (
    <Screen title="Add a role" permissions={["admin.roles.create"]} searchParams={searchParams} skeleton={<FormSkeleton />} load={(client, api) => [client.prefetchQuery(queries.roles(api))]}>
      <NewRole />
    </Screen>
  );
}
