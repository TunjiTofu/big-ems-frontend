"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { Field } from "@/components/shared/field";
import { FilterRow, FilterSelect, UnitFilter, usePlaces } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsReady } from "@/hooks/use-is-ready";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import { listStaff, readStaffAddress } from "@/lib/api/staff";
import type { PersonSummary } from "@/lib/api/types";
import { downloadCsv, listAll, toCsv } from "@/lib/csv";
import { EMPLOYMENT_TYPES, PERSON_STATUSES, toOptions } from "@/modules/staff/labels";

const typeOf = (person: PersonSummary) => (person.employmentType ? EMPLOYMENT_TYPES[person.employmentType] : "");
const COLUMNS: DataColumn<PersonSummary>[] = [
  { id: "name", header: "Name", sortable: true, cell: (person) => person.name },
  { id: "staffNo", header: "Staff number", sortable: true, cell: (person) => person.staffNo },
  { id: "jobTitle", header: "Job title", cell: (person) => person.jobTitle },
  { id: "place", header: "Unit and department", cell: (person) => [person.unit?.name, person.department?.name].filter(Boolean).join(", ") },
  { id: "type", header: "Type", cell: typeOf },
  { id: "status", header: "Status", cell: (person) => <StatusBadge status={person.status} /> },
];

export function Directory() {
  const { can, unitId } = useSession();
  const isReady = useIsReady();
  const { params, sort, update } = useListParams();
  const { nodes, nameOf } = usePlaces("staff.view");
  // A name is personal data, so the search stays out of the address.
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (text.trim() === search) return;
    const timer = setTimeout(() => {
      setSearch(text.trim());
      update({ page: null }, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [text, search, update]);

  const address = readStaffAddress(params, unitId);
  const query = { ...address, search: search || undefined };
  const staff = useQuery({ ...queries.staff(query), placeholderData: keepPreviousData });

  const unit = params.get("unit") ?? unitId ?? "all";
  const departments = unit === "all" ? [] : nodes.filter((node) => node.parentId === unit && can("staff.view", { orgPath: node.path }));
  const department = params.get("department");
  const filters = [
    search && `Search: ${search}`,
    address.orgNodeId && `${department ? "Department" : "Unit"}: ${nameOf(address.orgNodeId)}`,
    address.employmentType && `Type: ${EMPLOYMENT_TYPES[address.employmentType]}`,
    address.status && `Status: ${PERSON_STATUSES[address.status]}`,
  ].filter((filter): filter is string => Boolean(filter));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Staff"
        primaryAction={can("staff.create") && <Link href="/staff/new" className={buttonVariants()}>Add staff member</Link>}
      />
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
        <div className="lg:w-72">
          <Field label="Search by name or staff number">
            {(control) => <Input {...control} type="search" autoComplete="off" disabled={!isReady} value={text} onChange={(event) => setText(event.target.value)} />}
          </Field>
        </div>
        <FilterRow>
          <UnitFilter permission="staff.view" value={unit} onChange={(value) => update({ unit: value, department: null })} />
          {departments.length > 1 && (
            <FilterSelect label="Department" value={department ?? ""} options={[{ value: "", label: "All departments" }, ...departments.map(({ id, name }) => ({ value: id, label: name }))]} onChange={(value) => update({ department: value })} />
          )}
          <FilterSelect label="Type" value={address.employmentType ?? ""} options={[{ value: "", label: "All types" }, ...toOptions(EMPLOYMENT_TYPES)]} onChange={(value) => update({ type: value })} />
          <FilterSelect label="Status" value={address.status ?? ""} options={[{ value: "", label: "Any status" }, ...toOptions(PERSON_STATUSES)]} onChange={(value) => update({ status: value })} />
        </FilterRow>
      </div>
      <DataTable
        label="Staff"
        columns={COLUMNS}
        rows={staff.data?.data}
        meta={staff.data?.meta}
        rowId={(person) => person.id}
        rowHref={(person) => `/staff/${person.id}`}
        isLoading={staff.isPending}
        isRefreshing={staff.isPlaceholderData}
        error={staff.data ? null : staff.error}
        onRetry={() => void staff.refetch()}
        sort={sort}
        onSortChange={(next) => update({ sort: next })}
        onPageChange={(page) => update({ page: page > 1 ? page : null })}
        empty="There are no staff here yet."
        activeFilters={filters}
        onClearFilters={() => {
          setText("");
          setSearch("");
          update({ unit: unitId ? "all" : null, department: null, type: null, status: null });
        }}
        onExport={async () => {
          const people = await listAll((page) => listStaff({ ...query, page, perPage: 100 }));
          const rows = people.map((person) => [
            person.name, person.staffNo, person.jobTitle, person.unit?.name ?? null, person.department?.name ?? null, typeOf(person), PERSON_STATUSES[person.status],
          ]);
          downloadCsv("staff.csv", toCsv(["Name", "Staff number", "Job title", "Unit", "Department", "Type", "Status"], rows));
        }}
      />
    </div>
  );
}
