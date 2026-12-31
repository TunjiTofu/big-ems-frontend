import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { StaffRecord } from "./staff-record";

// The name stays out of the title: titles reach the browser's history.
export const metadata: Metadata = { title: "Staff record" };

export default function StaffRecordPage({ params, searchParams }: PageProps<"/staff/[id]">) {
  return (
    <Screen title="Staff record" permissions={["staff.view"]} params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.staffMember(context.params.id, api))]}>
      {({ params: { id } }) => <StaffRecord id={id} />}
    </Screen>
  );
}
