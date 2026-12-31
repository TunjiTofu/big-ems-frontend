import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { FileScreen } from "./file-screen";

// Names of files can be private, so they stay out of the title.
export const metadata: Metadata = { title: "File" };

export default function FilePage({ params, searchParams }: PageProps<"/files/item/[id]">) {
  return (
    <Screen title="File" permissions={["file.view", "file.oversee"]} params={params} searchParams={searchParams} load={(client, api, { params: { id } }) => [client.prefetchQuery(queries.file(id, api))]}>
      {({ params: { id } }) => <FileScreen key={id} id={id} />}
    </Screen>
  );
}
