import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { AuditScreen } from "./audit-log";
import { readAuditQuery } from "./read-query";

export const metadata: Metadata = { title: "Audit log" };

export default function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  return (
    <Screen title="Audit log" permissions={["audit.view"]} searchParams={searchParams} skeleton={<TableSkeleton />} load={(client, api, { search }) => [client.prefetchQuery(queries.audit(readAuditQuery(search), api))]}>
      <AuditScreen />
    </Screen>
  );
}
