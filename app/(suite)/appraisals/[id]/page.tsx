import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { AppraisalScreen } from "./appraisal-screen";

// The person's name stays out of the title: titles reach the browser's history.
export const metadata: Metadata = { title: "Appraisal" };

export default function AppraisalPage({ params, searchParams }: PageProps<"/appraisals/[id]">) {
  return (
    <Screen title="Appraisal" params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.appraisal(context.params.id, api))]}>
      {({ params: { id } }) => <AppraisalScreen id={id} />}
    </Screen>
  );
}
