import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage, readUnit } from "@/lib/api/queries";
import { SpendingLimitsScreen } from "./spending-limits";

export const metadata: Metadata = { title: "Spending limits" };

export default function SpendingLimitsPage({ searchParams }: PageProps<"/requisitions/limits">) {
  return (
    <Screen
      title="Spending limits"
      permissions={["requisition.limits.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId }) => [client.prefetchQuery(queries.orgNodes(api)), client.prefetchQuery(queries.spendingLimits({ orgNodeId: readUnit(search, unitId), page: readPage(search) }, api))]}
    >
      <SpendingLimitsScreen />
    </Screen>
  );
}
