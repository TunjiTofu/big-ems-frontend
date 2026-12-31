import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage, readUnit } from "@/lib/api/queries";
import { readAdvanceTab } from "../address";
import { Advances } from "./advances";

export const metadata: Metadata = { title: "Cash advances" };

export default function AdvancesPage({ searchParams }: PageProps<"/requisitions/advances">) {
  return (
    <Screen
      title="Cash advances"
      permissions={["requisition.create", "requisition.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId, can }) => {
        const tab = readAdvanceTab(search, can);
        return [client.prefetchQuery(queries.orgNodes(api)), client.prefetchQuery(queries.advances({ tab, orgNodeId: tab === "mine" ? undefined : readUnit(search, unitId), page: readPage(search) }, api))];
      }}
    >
      <Advances />
    </Screen>
  );
}
