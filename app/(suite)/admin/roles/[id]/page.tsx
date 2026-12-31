import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { RoleScreen } from "./role-screen";

export const metadata: Metadata = { title: "Role" };

export default function RolePage({ params, searchParams }: PageProps<"/admin/roles/[id]">) {
  return (
    <Screen title="Role" permissions={["admin.roles.view"]} params={params} searchParams={searchParams} load={(client, api, { params: { id } }) => [client.prefetchQuery(queries.role(id, api))]}>
      {({ params: { id } }) => <RoleScreen key={id} id={id} />}
    </Screen>
  );
}
