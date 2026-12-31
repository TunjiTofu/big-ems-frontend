"use client";

import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, DownloadIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ListMeta } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Pagination } from "./pagination";
import { SearchSelect } from "./search-select";
import { EmptyState, RequestFailed, TableSkeleton } from "./states";

export type DataColumn<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** The API must support sorting by this column's id. */
  sortable?: boolean;
  /** For money and quantities. */
  align?: "right";
};

type DataTableProps<T> = {
  /** Describes the table to screen readers, for example "Staff". */
  label: string;
  /** The first column names the row: it carries the link and heads the card on phones. */
  columns: DataColumn<T>[];
  rows: T[] | undefined;
  meta: ListMeta | undefined;
  rowId: (row: T) => string;
  rowHref?: (row: T) => string;
  isLoading: boolean;
  /** True while a new page or filter loads over the old rows. */
  isRefreshing?: boolean;
  error: unknown;
  onRetry: () => void;
  /** A column id, with a leading "-" for descending. */
  sort: string | null;
  onSortChange: (sort: string | null) => void;
  onPageChange: (page: number) => void;
  /** Shown when there is nothing at all. */
  empty: ReactNode;
  /** In words, for example "Unit: Supermarket". */
  activeFilters?: string[];
  onClearFilters?: () => void;
  /** Leave out where export is not allowed. */
  onExport?: () => Promise<void>;
};

// The server sorts, filters and pages, so the table needs no optional features.
const features = tableFeatures({});

export function DataTable<T extends object>(props: DataTableProps<T>) {
  const { label, columns, rows, meta, rowId, rowHref, sort, onSortChange, activeFilters = [], isRefreshing } = props;
  const data = useMemo(() => rows ?? [], [rows]);
  const definitions = useMemo(() => {
    const helper = createColumnHelper<typeof features, T>();
    return columns.map((column) =>
      helper.display({ id: column.id, header: column.header, cell: ({ row }) => column.cell(row.original) }),
    );
  }, [columns]);
  const table = useTable({ features, columns: definitions, data, getRowId: rowId });
  const byId = new Map(columns.map((column) => [column.id, column]));

  if (props.isLoading) return <TableSkeleton columnCount={columns.length} />;
  if (props.error) return <RequestFailed error={props.error} onRetry={props.onRetry} />;
  if (data.length === 0) {
    return activeFilters.length > 0 ? (
      <EmptyState action={props.onClearFilters && { label: "Clear filters", onClick: props.onClearFilters }}>
        Nothing matches these filters: {activeFilters.join(", ")}.
      </EmptyState>
    ) : (
      <EmptyState>{props.empty}</EmptyState>
    );
  }

  const [primary, ...others] = columns;
  return (
    <div className="flex flex-col gap-3" aria-busy={isRefreshing}>
      <div className="flex flex-wrap items-end justify-between gap-3 empty:hidden">
        <SortSelect columns={columns} sort={sort} onSortChange={onSortChange} />
        {props.onExport && <ExportButton onExport={props.onExport} />}
      </div>

      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className={cn("overflow-x-auto rounded-lg border bg-card max-sm:hidden", isRefreshing && "opacity-60")}
      >
        <table className="w-full text-left">
          <thead className="border-b bg-muted">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const column = byId.get(header.column.id)!;
                  return <HeaderCell key={header.id} column={column} sort={sort} onSortChange={onSortChange} />;
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y">
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className={cn("hover:bg-accent/50", rowHref && "relative")}>
                {row.getAllCells().map((cell, index) => (
                  <td
                    key={cell.id}
                    className={cn("px-4 py-3 align-top tabular-nums", byId.get(cell.column.id)?.align === "right" && "text-right")}
                  >
                    {index === 0 && rowHref ? (
                      // The link covers its whole row, so a click anywhere opens the record.
                      <Link
                        href={rowHref(row.original)}
                        className="font-medium text-primary outline-none after:absolute after:inset-0 hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
                      >
                        <table.FlexRender cell={cell} />
                      </Link>
                    ) : (
                      <table.FlexRender cell={cell} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-label={label} className={cn("flex flex-col gap-3 sm:hidden", isRefreshing && "opacity-60")}>
        {data.map((row) => (
          <li key={rowId(row)} className="relative rounded-lg border bg-card p-4">
            <div className="font-medium break-words">
              {rowHref ? (
                <Link href={rowHref(row)} className="text-primary after:absolute after:inset-0">{primary.cell(row)}</Link>
              ) : (
                primary.cell(row)
              )}
            </div>
            <dl className="mt-2 flex flex-col gap-1">
              {others.map((column) => (
                <div key={column.id} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{column.header}</dt>
                  <dd className="min-w-0 text-right break-words tabular-nums">{column.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      {meta && <Pagination meta={meta} onPageChange={props.onPageChange} />}
    </div>
  );
}

function HeaderCell<T>({ column, sort, onSortChange }: { column: DataColumn<T> } & Pick<DataTableProps<T>, "sort" | "onSortChange">) {
  const direction = sort === column.id ? "ascending" : sort === `-${column.id}` ? "descending" : undefined;
  const Icon = direction === "ascending" ? ArrowUpIcon : direction === "descending" ? ArrowDownIcon : ArrowUpDownIcon;
  const isRight = column.align === "right";
  return (
    <th scope="col" aria-sort={direction} className={cn("px-4 py-2 font-medium whitespace-nowrap", isRight && "text-right")}>
      {column.sortable ? (
        <button
          type="button"
          className="-mx-1 inline-flex min-h-8 items-center gap-1 rounded-sm px-1 hover:text-primary focus-visible:outline-2"
          onClick={() => onSortChange(direction === "ascending" ? `-${column.id}` : column.id)}
        >
          {column.header}
          <Icon aria-hidden className={cn("size-3.5", !direction && "text-muted-foreground")} />
        </button>
      ) : (
        column.header
      )}
    </th>
  );
}

/** Cards have no column headings, so phones sort with a menu. */
function SortSelect<T>({ columns, sort, onSortChange }: Pick<DataTableProps<T>, "columns" | "sort" | "onSortChange">) {
  const id = useId();
  const sortable = columns.filter((column) => column.sortable);
  if (sortable.length === 0) return null;
  return (
    <div className="flex flex-1 flex-col gap-1.5 sm:hidden">
      <label htmlFor={id} className="font-medium">Sort by</label>
      <SearchSelect
        id={id}
        value={sort ?? ""}
        onChange={(next) => onSortChange(next || null)}
        options={[
          { value: "", label: "Usual order" },
          ...sortable.flatMap((column) => [{ value: column.id, label: `${column.header}, first to last` }, { value: `-${column.id}`, label: `${column.header}, last to first` }]),
        ]}
      />
    </div>
  );
}

function ExportButton({ onExport }: { onExport: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");
  return (
    <div className="ml-auto flex items-center gap-3">
      {state === "failed" && <p role="alert" className="type-small text-destructive">The export did not work. Try again.</p>}
      <Button
        variant="outline"
        disabled={state === "working"}
        onClick={async () => {
          setState("working");
          setState(await onExport().then(() => "idle" as const, () => "failed" as const));
        }}
      >
        <DownloadIcon aria-hidden />
        {state === "working" ? "Exporting…" : "Export CSV"}
      </Button>
    </div>
  );
}
