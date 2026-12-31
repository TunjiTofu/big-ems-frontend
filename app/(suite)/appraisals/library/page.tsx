import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { KpiLibrary } from "./kpi-library";

export const metadata: Metadata = { title: "KPI library" };

export default function LibraryPage({ searchParams }: PageProps<"/appraisals/library">) {
  return (
    <Screen
      title="KPI library" permissions={["appraisal.settings.view"]} searchParams={searchParams}
      load={(client, api) => [client.prefetchQuery(queries.appraisalLibrary(api)), client.prefetchQuery(queries.appraisalSettings(api))]}
    >
      <KpiLibrary />
    </Screen>
  );
}
