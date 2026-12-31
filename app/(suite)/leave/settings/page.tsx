import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { LeaveSettings } from "./leave-settings";

export const metadata: Metadata = { title: "Leave settings" };

export default function LeaveSettingsPage({ searchParams }: PageProps<"/leave/settings">) {
  return (
    <Screen
      title="Leave settings"
      permissions={["leave.settings.view"]}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={8} />}
      load={(client, api) => [client.prefetchQuery(queries.leaveSettings(api)), client.prefetchQuery(queries.calendarSettings(api)), client.prefetchQuery(queries.orgNodes(api))]}
    >
      <LeaveSettings />
    </Screen>
  );
}
