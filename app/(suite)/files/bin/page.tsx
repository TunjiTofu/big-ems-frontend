import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries, readPage } from "@/lib/api/queries";
import { RecycleBin } from "./recycle-bin";

export const metadata: Metadata = { title: "Recycle bin" };

export default function BinPage({ searchParams }: PageProps<"/files/bin">) {
  return (
    <Screen
      title="Recycle bin" permissions={["file.view"]} searchParams={searchParams} skeleton={<TableSkeleton />}
      load={(client, api, { search }) => [client.prefetchQuery(queries.fileSpaces(api)), client.prefetchQuery(queries.deletedFiles(readPage(search), api))]}
    >
      <RecycleBin />
    </Screen>
  );
}
