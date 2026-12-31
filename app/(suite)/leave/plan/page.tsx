import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readUnit } from "@/lib/api/queries";
import { LeavePlanView } from "./leave-plan";
import { readYear } from "./year";

export const metadata: Metadata = { title: "Leave plan" };

export default function LeavePlanPage({ searchParams }: PageProps<"/leave/plan">) {
  return (
    <Screen
      title="Leave plan"
      permissions={["leave.create", "leave.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId }) => [
        client.prefetchQuery(queries.leavePlan(readYear(search), readUnit(search, unitId), api)), client.prefetchQuery(queries.calendarSettings(api)), client.prefetchQuery(queries.orgNodes(api)),
      ]}
    >
      <LeavePlanView />
    </Screen>
  );
}
