import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage } from "@/lib/api/queries";
import { AccessChangesScreen } from "./access-changes";

export const metadata: Metadata = { title: "Sensitive access" };

export default function AccessChangesPage({ searchParams }: PageProps<"/admin/access-changes">) {
  return (
    <Screen
      title="Sensitive access" permissions={["admin.roles.view"]} searchParams={searchParams}
      load={(client, api, { search }) => [client.prefetchQuery(queries.accessChanges({ tab: search.get("tab") === "decided" ? "decided" : "waiting", page: readPage(search) }, api))]}
    >
      <AccessChangesScreen />
    </Screen>
  );
}
