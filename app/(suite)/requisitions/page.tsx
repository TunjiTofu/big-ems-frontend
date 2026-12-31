import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage, readUnit } from "@/lib/api/queries";
import { readListAddress } from "./address";
import { Requisitions } from "./requisitions";

export const metadata: Metadata = { title: "Requisitions" };

export default function RequisitionsPage({ searchParams }: PageProps<"/requisitions">) {
  return (
    <Screen
      title="Requisitions"
      permissions={["requisition.create", "requisition.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId, can }) => {
        const { tab, status, type, report } = readListAddress(search, can);
        const orgNodeId = readUnit(search, unitId);
        const page = readPage(search);
        if (tab === "mine") return [client.prefetchQuery(queries.requisitions({ scope: "mine", page }, api)), client.prefetchQuery(queries.requisitionDrafts(api))];
        if (tab === "unit") return [client.prefetchQuery(queries.requisitions({ scope: "unit", status, type, page }, api))];
        return [
          client.prefetchQuery(queries.orgNodes(api)),
          ...(tab === "all" ? [client.prefetchQuery(queries.requisitions({ scope: "all", status, type, orgNodeId, page }, api))] : []),
          ...(tab === "reports" && report === "open" ? [client.prefetchQuery(queries.openRequisitions({ orgNodeId, page }, api))] : []),
        ];
      }}
    >
      <Requisitions />
    </Screen>
  );
}
