import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { AppraisalCycles } from "./appraisal-cycles";

export const metadata: Metadata = { title: "Appraisal cycles" };

export default function CyclesPage({ searchParams }: PageProps<"/appraisals/cycles">) {
  return (
    <Screen
      title="Appraisal cycles" permissions={["appraisal.settings.view"]} searchParams={searchParams}
      load={(client, api) => [client.prefetchQuery(queries.appraisalCycles(api)), client.prefetchQuery(queries.orgNodes(api))]}
    >
      <AppraisalCycles />
    </Screen>
  );
}
