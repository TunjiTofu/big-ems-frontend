import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Invite a person" };

export default function InvitePage({ searchParams }: PageProps<"/admin/users/new">) {
  return (
    <Screen title="Invite a person" permissions={["admin.users.create"]} searchParams={searchParams} skeleton={<FormSkeleton />} load={(client, api) => [client.prefetchQuery(queries.roles(api)), client.prefetchQuery(queries.orgNodes(api))]}>
      <InviteForm />
    </Screen>
  );
}
