"use client";

import { useQuery } from "@tanstack/react-query";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SearchSelect } from "@/components/shared/search-select";
import { FormSkeleton } from "@/components/shared/states";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import { RoleForm } from "../role-form";

export function NewRole() {
  const { params, update } = useListParams();
  const from = params.get("from") ?? "";
  const roles = useQuery(queries.roles());
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="Add a role" back={{ href: "/admin/roles", label: "Roles" }} />
      <QueryView query={roles} skeleton={<FormSkeleton />}>
        {({ data }) => (
          <>
            <div className="max-w-[720px]"><Field label="Start from">{(control) => <SearchSelect {...control} value={from} options={[{ value: "", label: "An empty role" }, ...data.map(({ id, name }) => ({ value: id, label: `A copy of ${name}` }))]} onChange={(next) => update({ from: next }, { replace: true })} />}</Field></div>
            <RoleForm key={from} copyOf={data.find(({ id }) => id === from)} />
          </>
        )}
      </QueryView>
    </div>
  );
}
