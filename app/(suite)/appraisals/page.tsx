import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { MyAppraisals } from "./my-appraisals";

export const metadata: Metadata = { title: "My appraisals" };

export default function MyAppraisalsPage({ searchParams }: PageProps<"/appraisals">) {
  return (
    <Screen title="My appraisals" permissions={["appraisal.own"]} searchParams={searchParams} load={(client, api) => [client.prefetchQuery(queries.myAppraisals(api))]}>
      <MyAppraisals />
    </Screen>
  );
}
