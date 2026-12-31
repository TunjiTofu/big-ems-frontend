import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { FileReportsScreen } from "./file-reports";

export const metadata: Metadata = { title: "File reports" };

export default function FileReportsPage({ searchParams }: PageProps<"/files/reports">) {
  return (
    <Screen title="File reports" permissions={["file.report.view"]} searchParams={searchParams} load={(client, api) => [client.prefetchQuery(queries.fileReports(api))]}>
      <FileReportsScreen />
    </Screen>
  );
}
