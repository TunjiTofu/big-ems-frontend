import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { OrganisationScreen } from "./organisation-screen";

export const metadata: Metadata = { title: "Organisation" };

export default function OrganisationPage({ searchParams }: PageProps<"/admin/organisation">) {
  return (
    <Screen title="Organisation" permissions={["admin.organisation.view"]} searchParams={searchParams} load={(client, api) => [client.prefetchQuery(queries.organisation(api))]}>
      <OrganisationScreen />
    </Screen>
  );
}
