import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { NewUnitForm } from "./new-unit-form";

export const metadata: Metadata = { title: "Add a unit" };

export default function NewUnitPage({ searchParams }: PageProps<"/admin/organisation/new">) {
  return (
    <Screen title="Add a unit" permissions={["admin.organisation.create"]} searchParams={searchParams} skeleton={<FormSkeleton />} load={(client, api) => [client.prefetchQuery(queries.unitTemplates(api))]}>
      <NewUnitForm />
    </Screen>
  );
}
