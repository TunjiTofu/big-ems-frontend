import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage, readUnit } from "@/lib/api/queries";
import { readTeamAddress } from "./address";
import { TeamAppraisals } from "./team-appraisals";

export const metadata: Metadata = { title: "Team appraisals" };

export default function TeamAppraisalsPage({ searchParams }: PageProps<"/appraisals/team">) {
  return (
    <Screen
      title="Team appraisals"
      permissions={["appraisal.review", "appraisal.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId }) => {
        const { tab, stage, turn, cycleId } = readTeamAddress(search);
        return [
          client.prefetchQuery(queries.orgNodes(api)),
          client.prefetchQuery(queries.appraisalCycles(api)),
          ...(tab === "appraisals" ? [client.prefetchQuery(queries.teamAppraisals({ cycleId, stage, turn, orgNodeId: readUnit(search, unitId), page: readPage(search) }, api))] : []),
        ];
      }}
    >
      <TeamAppraisals />
    </Screen>
  );
}
