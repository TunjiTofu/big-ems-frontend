import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { StaffFiles } from "./staff-files";

export const metadata: Metadata = { title: "Private files of staff" };

export default function StaffFilesPage({ searchParams }: PageProps<"/files/staff">) {
  return (
    <Screen title="Private files of staff" permissions={["file.oversee"]} searchParams={searchParams} skeleton={<TableSkeleton />} load={(client, api) => [client.prefetchQuery(queries.filePeople({}, api))]}>
      <StaffFiles />
    </Screen>
  );
}
