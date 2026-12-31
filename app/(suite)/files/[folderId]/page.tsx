import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { FileBrowser } from "../browser";
import { readFileQuery } from "../read-query";

// The name of a folder can say something about a person, so it stays out of the title.
export const metadata: Metadata = { title: "Folder" };

export default function FolderPage({ params, searchParams }: PageProps<"/files/[folderId]">) {
  return (
    <Screen
      title="Folder" permissions={["file.view", "file.oversee"]} params={params} searchParams={searchParams} skeleton={<TableSkeleton />}
      load={(client, api, { params: { folderId }, search }) => [client.prefetchQuery(queries.fileSpaces(api)), client.prefetchQuery(queries.files(readFileQuery(search, folderId), api))]}
    >
      {({ params: { folderId } }) => <FileBrowser key={folderId} folderId={folderId} />}
    </Screen>
  );
}
