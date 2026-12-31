import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { EditRole } from "./edit-role";

export const metadata: Metadata = { title: "Change role" };

export default function EditRolePage({ params, searchParams }: PageProps<"/admin/roles/[id]/edit">) {
  return (
    <Screen title="Change role" permissions={["admin.roles.edit"]} params={params} searchParams={searchParams} skeleton={<FormSkeleton />} load={(client, api, { params: { id } }) => [client.prefetchQuery(queries.role(id, api))]}>
      {({ params: { id } }) => <EditRole key={id} id={id} />}
    </Screen>
  );
}
