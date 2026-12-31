import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { AccountsScreen } from "./accounts-screen";
import { readAccountQuery } from "./read-query";

export const metadata: Metadata = { title: "Users" };

export default function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <Screen title="Users" permissions={["admin.users.view"]} searchParams={searchParams} skeleton={<TableSkeleton />} load={(client, api, { search }) => [client.prefetchQuery(queries.accounts(readAccountQuery(search), api))]}>
      <AccountsScreen />
    </Screen>
  );
}
