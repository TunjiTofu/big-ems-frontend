import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { Letter } from "./letter";

export const metadata: Metadata = { title: "Leave approval letter" };

export default function LetterPage({ params, searchParams }: PageProps<"/leave/[id]/letter">) {
  return (
    <Screen title="Leave approval letter" params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.approval(context.params.id, api))]}>
      {({ params: { id } }) => <Letter id={id} appUrl={process.env.APP_URL ?? ""} />}
    </Screen>
  );
}
