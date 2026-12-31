import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { SystemSettingsScreen } from "./system-settings";

export const metadata: Metadata = { title: "System settings" };

export default function SystemSettingsPage({ searchParams }: PageProps<"/admin/settings">) {
  return (
    <Screen title="System settings" permissions={["system.settings.view"]} searchParams={searchParams} skeleton={<FormSkeleton />} load={(client, api) => [client.prefetchQuery(queries.systemSettings(api))]}>
      <SystemSettingsScreen />
    </Screen>
  );
}
