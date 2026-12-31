import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { readStaffAddress } from "@/lib/api/staff";
import { Directory } from "./directory";

export const metadata: Metadata = { title: "Staff" };

export default function StaffPage({ searchParams }: PageProps<"/staff">) {
  return (
    <Screen
      title="Staff"
      permissions={["staff.view"]}
      searchParams={searchParams}
      skeleton={<TableSkeleton columnCount={6} rowCount={10} />}
      load={(client, api, { search, unitId }) => [client.prefetchQuery(queries.staff(readStaffAddress(search, unitId), api)), client.prefetchQuery(queries.orgNodes(api))]}
    >
      <Directory />
    </Screen>
  );
}
