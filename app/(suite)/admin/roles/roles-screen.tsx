"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { FilterRow, FilterSelect } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import type { RoleSummary } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { ACTION_NAMES, ALL_PERMISSIONS } from "@/modules/admin/permission-catalogue";
import { SensitiveMark } from "../access-list";

const COLUMNS: DataColumn<RoleSummary>[] = [
  { id: "name", header: "Role", cell: (role) => <span className="inline-flex flex-wrap items-center gap-2">{role.name}{role.retired && <StatusBadge status="role_retired" />}</span> },
  { id: "description", header: "Who it is for", cell: (role) => role.description },
  { id: "people", header: "People", align: "right", cell: (role) => formatNumber(role.people) },
  { id: "permissions", header: "Permissions", align: "right", cell: (role) => formatNumber(role.permissions.length) },
  { id: "sensitive", header: "Sensitive access", cell: (role) => (role.hasSensitive ? <SensitiveMark /> : "No") },
];
const PERMISSION_OPTIONS = ALL_PERMISSIONS.map(({ id, name, action, menu }) => ({ value: id, label: action === "extra" ? `${menu.name}: ${name}` : `${menu.name}: ${ACTION_NAMES[action]}` }));

export function RolesScreen() {
  const { can } = useSession();
  const { params, update } = useListParams();
  const roles = useQuery(queries.roles());
  const allows = params.get("allows") ?? "";
  const rows = roles.data?.data.filter(({ permissions }) => !allows || permissions.includes(allows));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Roles" description="A role says what people can do in each menu. People get access only through roles." primaryAction={can("admin.roles.create") && <Link href="/admin/roles/new" className={buttonVariants()}>Add a role</Link>} />
      <FilterRow><div className="col-span-full sm:w-80 [&_[data-slot=input-group]]:w-full"><FilterSelect label="Roles that allow" value={allows} options={[{ value: "", label: "Anything" }, ...PERMISSION_OPTIONS]} onChange={(next) => update({ allows: next })} /></div></FilterRow>
      <DataTable
        label="Roles" columns={COLUMNS} rows={rows} meta={undefined} rowId={({ id }) => id} rowHref={({ id }) => `/admin/roles/${id}`} isLoading={roles.isPending} error={roles.data ? null : roles.error} onRetry={() => void roles.refetch()} sort={null} onSortChange={() => undefined} onPageChange={() => undefined}
        empty="No role is set up yet." activeFilters={allows ? [PERMISSION_OPTIONS.find(({ value }) => value === allows)?.label ?? allows] : []} onClearFilters={() => update({ allows: null })}
      />
    </div>
  );
}
