"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { formatFileSize } from "@/components/shared/file-upload";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import type { FileReports } from "@/lib/api/types";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Row<K extends keyof FileReports> = FileReports[K][number];
const share = ({ used, limit }: Row<"storage">) => (limit > 0 ? Math.min(100, (used / limit) * 100) : 0);
const STORAGE: DataColumn<Row<"storage">>[] = [
  { id: "name", header: "Unit", cell: (row) => row.name },
  { id: "files", header: "Files", align: "right", cell: (row) => formatNumber(row.files) },
  { id: "used", header: "Room used", align: "right", cell: (row) => <span className="whitespace-nowrap">{row.used === 0 ? "None" : formatFileSize(row.used)}</span> },
  { id: "share", header: "Of its limit", align: "right", cell: (row) => <span className={cn("whitespace-nowrap", share(row) > 90 && "font-medium text-destructive")}>{share(row) > 0 && share(row) < 1 ? "Less than 1%" : `${Math.round(share(row))}%`}</span> },
];
const OUTSIDE: DataColumn<Row<"outside">>[] = [
  { id: "name", header: "File", cell: (row) => <span className="wrap-anywhere">{row.name}</span> }, { id: "owner", header: "Owner", cell: (row) => row.owner }, { id: "until", header: "Last day", cell: (row) => formatDate(row.expiresOn) }, { id: "opened", header: "Opened", align: "right", cell: (row) => formatNumber(row.opened) },
];
const USED: DataColumn<Row<"mostUsed">>[] = [
  { id: "name", header: "File", cell: (row) => <span className="wrap-anywhere">{row.name}</span> }, { id: "place", header: "Where", cell: (row) => row.place }, { id: "opened", header: "Opened", align: "right", cell: (row) => formatNumber(row.opened) },
];
const PAST: DataColumn<Row<"pastRetention">>[] = [
  { id: "name", header: "Official record", cell: (row) => <span className="wrap-anywhere">{row.name}</span> }, { id: "place", header: "Where", cell: (row) => row.place }, { id: "until", header: "Had to be kept until", cell: (row) => formatDate(row.keepUntil) },
];

export function FileReportsScreen() {
  const reports = useQuery(queries.fileReports());
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="File reports" description="Private files are counted nowhere here, and their names never appear." />
      <QueryView query={reports} skeleton={<DetailSkeleton />}>
        {({ data }) => (
          <>
            <Report title="Room used by unit" rows={data.storage} columns={STORAGE} empty="No unit has files yet." csv={["storage", ["Unit", "Files", "Used (bytes)", "Limit (bytes)"], (row) => [row.name, row.files, row.used, row.limit]]} />
            <Report title="Shared with people outside BIG" rows={data.outside} columns={OUTSIDE} empty="No file is shared with people outside BIG." csv={["outside-links", ["File", "Owner", "Last day", "Opened"], (row) => [row.name, row.owner, row.expiresOn, row.opened]]} />
            <Report title="Most used" rows={data.mostUsed} columns={USED} empty="Nobody has opened a file yet." csv={["most-used-files", ["File", "Where", "Opened"], (row) => [row.name, row.place, row.opened]]} />
            <Report title="Official records that may go" rows={data.pastRetention} columns={PAST} empty="Every official record still has to be kept." csv={["past-retention", ["File", "Where", "Kept until"], (row) => [row.name, row.place, row.keepUntil]]} />
          </>
        )}
      </QueryView>
    </div>
  );
}

function Report<T extends { id: string }>({ title, rows, columns, empty, csv: [file, headers, line] }: { title: string; rows: T[]; columns: DataColumn<T>[]; empty: ReactNode; csv: [file: string, headers: string[], line: (row: T) => (string | number)[]] }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="type-section-title">{title}</h2>
      <div className={rows.length === 0 ? "rounded-lg border bg-card" : undefined}>
        <DataTable label={title} columns={columns} rows={rows} meta={undefined} rowId={({ id }) => id} isLoading={false} error={null} onRetry={() => undefined} sort={null} onSortChange={() => undefined} onPageChange={() => undefined} empty={empty} onExport={async () => downloadCsv(`${file}.csv`, toCsv(headers, rows.map(line)))} />
      </div>
    </section>
  );
}
