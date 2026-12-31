"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { EmptyState, FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { RoleForm } from "../../role-form";

export function EditRole({ id }: { id: string }) {
  const role = useQuery(queries.role(id));
  return (
    <QueryView query={role} skeleton={<FormSkeleton />}>
      {({ data }) => (
        <div className="flex flex-col gap-4 sm:gap-6">
          <PageHeader title={`Change ${data.name}`} back={{ href: `/admin/roles/${id}`, label: data.name }} />
          {data.changeProblem ? <div className="rounded-lg border bg-card"><EmptyState action={{ label: "Go back to the role", href: `/admin/roles/${id}` }}>{data.changeProblem}</EmptyState></div> : <RoleForm role={data} />}
        </div>
      )}
    </QueryView>
  );
}
