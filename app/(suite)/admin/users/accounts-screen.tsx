"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { Field } from "@/components/shared/field";
import { FilterRow, FilterSelect, usePlaces } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/relative-time";
import { STATUSES } from "@/components/shared/status";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useListParams } from "@/hooks/use-list-params";
import { useSettled } from "@/hooks/use-settled";
import { listAccounts } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { AccountSummary } from "@/lib/api/types";
import { downloadCsv, listAll, toCsv } from "@/lib/csv";
import { SensitiveMark } from "../access-list";
import { ACCOUNT_TABS, readAccountQuery } from "./read-query";

const COLUMNS: DataColumn<AccountSummary>[] = [
  { id: "name", header: "Name", cell: (person) => person.name },
  { id: "job", header: "Job title", cell: (person) => person.jobTitle },
  { id: "place", header: "Works at", cell: (person) => person.place },
  { id: "roles", header: "Roles", cell: (person) => <span className="flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:justify-end">{person.roles.join(", ") || "None"}{person.hasSensitive && <SensitiveMark />}</span> },
  { id: "last", header: "Last sign-in", cell: (person) => <span className="whitespace-nowrap">{person.lastSignInAt ? <RelativeTime value={person.lastSignInAt} /> : "Never"}</span> },
  { id: "state", header: "Account", cell: (person) => <StatusBadge status={person.state} /> },
];

export function AccountsScreen() {
  const { can } = useSession();
  const { params, update, addressOf } = useListParams();
  const [text, setText] = useState("");
  const query = readAccountQuery(params, useSettled(text.trim()));
  const accounts = useQuery({ ...queries.accounts(query), placeholderData: keepPreviousData });
  const roles = useQuery({ ...queries.roles(), enabled: can("admin.roles.view") }).data?.data ?? [];
  const { units, nameOf } = usePlaces("admin.users.view");
  const roleName = (id: string) => roles.find((role) => role.id === id)?.name ?? "chosen role";
  const counts = accounts.data?.meta.counts;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Users" primaryAction={can("admin.users.create") && <Link href="/admin/users/new" className={buttonVariants()}>Invite a person</Link>} />
      <StatusTabs label="Accounts by state" value={query.state ?? "all"} hrefFor={(state) => addressOf({ state: state === "all" ? null : state })} onChange={(state) => update({ state: state === "all" ? null : state })} tabs={ACCOUNT_TABS.map((state) => ({ value: state, label: state === "all" ? "All" : STATUSES[state].label, count: counts?.[state] }))} />
      <FilterRow>
        <div className="col-span-full sm:w-64"><Field label="Find a person">{(control) => <Input {...control} type="search" autoComplete="off" placeholder="Name, number or email" value={text} onChange={(event) => { setText(event.target.value); if (query.page) update({}, { replace: true }); }} />}</Field></div>
        {roles.length > 0 && <FilterSelect label="Role" value={query.role ?? ""} options={[{ value: "", label: "All roles" }, ...roles.map(({ id, name }) => ({ value: id, label: name }))]} onChange={(role) => update({ role })} />}
        <FilterSelect label="Unit" value={query.orgNodeId ?? ""} options={[{ value: "", label: "All units" }, ...units.map(({ id, name }) => ({ value: id, label: name }))]} onChange={(place) => update({ place })} />
      </FilterRow>
      <DataTable
        label="Users" columns={COLUMNS} rows={accounts.data?.data} meta={accounts.data?.meta} rowId={({ id }) => id} rowHref={({ id }) => `/admin/users/${id}`} isLoading={accounts.isPending} isRefreshing={accounts.isPlaceholderData} error={accounts.data ? null : accounts.error}
        onRetry={() => void accounts.refetch()} sort={null} onSortChange={() => undefined} onPageChange={(page) => update({ page: page > 1 ? page : null })} empty="Nobody is here."
        activeFilters={[query.search && `“${query.search}”`, query.role && roleName(query.role), query.orgNodeId && nameOf(query.orgNodeId)].filter((item): item is string => Boolean(item))}
        onClearFilters={() => { setText(""); update({ role: null, place: null }); }}
        onExport={async () => downloadCsv("users.csv", toCsv(["Name", "Staff number", "Email", "Job title", "Works at", "Roles", "Sensitive access", "Account", "Last sign-in"], (await listAll((page) => listAccounts({ ...query, page, perPage: 100 }))).map((person) => [person.name, person.staffNo ?? "", person.email ?? "", person.jobTitle, person.place, person.roles.join("; "), person.hasSensitive ? "Yes" : "No", STATUSES[person.state].label, person.lastSignInAt ?? ""])))}
      />
    </div>
  );
}
