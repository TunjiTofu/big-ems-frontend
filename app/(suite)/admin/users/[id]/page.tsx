import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { AccountScreen } from "./account-screen";

// The name stays out of the title, because titles are kept in the browser's history.
export const metadata: Metadata = { title: "Account" };

export default function AccountPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  return (
    <Screen title="Account" permissions={["admin.users.view"]} params={params} searchParams={searchParams} load={(client, api, { params: { id } }) => [client.prefetchQuery(queries.account(id, api))]}>
      {({ params: { id } }) => <AccountScreen key={id} id={id} />}
    </Screen>
  );
}
