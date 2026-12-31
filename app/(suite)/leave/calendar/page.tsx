import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readUnit } from "@/lib/api/queries";
import { LeaveCalendarView } from "./leave-calendar";
import { readMonth } from "./month";

export const metadata: Metadata = { title: "Leave calendar" };

export default function LeaveCalendarPage({ searchParams }: PageProps<"/leave/calendar">) {
  return (
    <Screen
      title="Leave calendar"
      permissions={["leave.create", "leave.view"]}
      searchParams={searchParams}
      load={(client, api, { search, unitId, can }) => [
        client.prefetchQuery(queries.leaveCalendar(readMonth(search), can("leave.view") ? readUnit(search, unitId) : undefined, api)), client.prefetchQuery(queries.orgNodes(api)),
      ]}
    >
      <LeaveCalendarView />
    </Screen>
  );
}
