import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage, readUnit } from "@/lib/api/queries";
import { TeamLeave } from "./team-leave";
import { readTeamAddress } from "./address";

export const metadata: Metadata = { title: "Team leave" };

export default function TeamLeavePage({ searchParams }: PageProps<"/leave/team">) {
  return (
    <Screen
      title="Team leave"
      permissions={["leave.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId }) => {
        const { tab, status, type } = readTeamAddress(search);
        const orgNodeId = readUnit(search, unitId);
        const page = readPage(search);
        return [
          client.prefetchQuery(queries.orgNodes(api)),
          client.prefetchQuery(queries.leaveRequests({ scope: "team", late: true, orgNodeId, page: tab === "late" ? page : 1 }, api)),
          ...(tab === "requests" ? [client.prefetchQuery(queries.leaveRequests({ scope: "team", status, type, orgNodeId, page }, api)), client.prefetchQuery(queries.leaveForm(undefined, api))] : []),
          ...(tab === "balances" ? [client.prefetchQuery(queries.teamBalances({ orgNodeId, page }, api))] : []),
        ];
      }}
    >
      <TeamLeave />
    </Screen>
  );
}
