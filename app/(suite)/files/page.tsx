import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { FileBrowser } from "./browser";
import { readFileQuery } from "./read-query";

export const metadata: Metadata = { title: "Files" };

export default function FilesPage({ searchParams }: PageProps<"/files">) {
  return (
    <Screen
      title="Files" permissions={["file.view", "file.oversee"]} searchParams={searchParams} skeleton={<TableSkeleton />}
      load={(client, api, { search }) => [client.prefetchQuery(queries.fileSpaces(api)), client.prefetchQuery(queries.files(readFileQuery(search), api))]}
    >
      <FileBrowser />
    </Screen>
  );
}
