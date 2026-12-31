import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage } from "@/lib/api/queries";
import { MyLeave } from "./my-leave";

export const metadata: Metadata = { title: "My leave" };

export default function MyLeavePage({ searchParams }: PageProps<"/leave">) {
  return (
    <Screen
      title="My leave"
      permissions={["leave.create"]}
      searchParams={searchParams}
      load={(client, api, { search }) => [
        client.prefetchQuery(queries.leaveRequests({ page: readPage(search) }, api)),
        client.prefetchQuery(queries.leaveBalances(api)),
        client.prefetchQuery(queries.calendarSettings(api)),
        client.prefetchQuery(queries.draft("leave", api)),
      ]}
    >
      <MyLeave />
    </Screen>
  );
}
