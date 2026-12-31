import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { RolesScreen } from "./roles-screen";

export const metadata: Metadata = { title: "Roles" };

export default function RolesPage({ searchParams }: PageProps<"/admin/roles">) {
  return (
    <Screen title="Roles" permissions={["admin.roles.view"]} searchParams={searchParams} skeleton={<TableSkeleton />} load={(client, api) => [client.prefetchQuery(queries.roles(api))]}>
      <RolesScreen />
    </Screen>
  );
}
