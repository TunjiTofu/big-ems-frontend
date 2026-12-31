"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { Field } from "@/components/shared/field";
import { formatFileSize } from "@/components/shared/file-upload";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { Input } from "@/components/ui/input";
import { useSettled } from "@/hooks/use-settled";
import { queries } from "@/lib/api/queries";
import type { OversightPerson } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { spaceHref } from "../address";

const COLUMNS: DataColumn<OversightPerson>[] = [
  { id: "name", header: "Name", cell: (person) => person.name },
  { id: "job", header: "Job title", cell: (person) => person.jobTitle },
  { id: "unit", header: "Unit", cell: (person) => person.unit },
  { id: "files", header: "Files", align: "right", cell: (person) => formatNumber(person.files) },
  { id: "size", header: "Room used", align: "right", cell: (person) => (person.size === 0 ? "None" : formatFileSize(person.size)) },
];

/** The words typed here can be a name, so they stay out of the address. */
export function StaffFiles() {
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const search = useSettled(text.trim());
  const people = useQuery({ ...queries.filePeople({ search: search || undefined, page: page > 1 ? page : undefined }), placeholderData: keepPreviousData });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Private files of staff" />
      <Notice tone="info">Open private files only when your work needs it. BIG-EMS writes down every file you open, and the owner can see it.</Notice>
      <div className="max-w-md"><Field label="Find a person">{(control) => <Input {...control} type="search" autoComplete="off" placeholder="Name or staff number" value={text} onChange={(event) => { setText(event.target.value); setPage(1); }} />}</Field></div>
      <DataTable
        label="Private files of staff" columns={COLUMNS} rows={people.data?.data} meta={people.data?.meta} rowId={({ id }) => id} rowHref={({ id }) => spaceHref(`me:${id}`)} isLoading={people.isPending} isRefreshing={people.isPlaceholderData} error={people.data ? null : people.error}
        onRetry={() => void people.refetch()} sort={null} onSortChange={() => undefined} onPageChange={setPage} empty="Nobody has private files yet." activeFilters={search ? [`“${search}”`] : []} onClearFilters={() => setText("")}
      />
    </div>
  );
}
