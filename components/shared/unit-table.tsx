"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { useSession } from "@/components/shell/session-context";
import { useListParams } from "@/hooks/use-list-params";
import type { ListResponse } from "@/lib/api/types";
import { downloadCsv, listAll, toCsv } from "@/lib/csv";
import type { Permission } from "@/lib/permissions";
import { type DataColumn, DataTable } from "./data-table";
import { usePlaces } from "./list-filters";

type UnitTableProps<T> = {
  /** Decides which units the person may look into. */
  permission: Permission;
  label: string;
  columns: DataColumn<T>[];
  query: UseQueryResult<ListResponse<T>>;
  rowId: (row: T) => string;
  rowHref?: (row: T) => string;
  empty: string;
  orgNodeId: string | undefined;
  /** Filters other than the unit, in words, and how to clear them. */
  filters?: (string | undefined | false)[];
  clear?: Record<string, null>;
  exportAs?: { file: string; headers: string[]; load: (page: number) => Promise<ListResponse<T>>; row: (item: T) => (string | number | null)[] };
};

/** A list limited to a unit: its page and filters live in the address, and it can be exported. */
export function UnitTable<T extends object>({ permission, query, orgNodeId, filters = [], clear = {}, exportAs, ...table }: UnitTableProps<T>) {
  const { unitId } = useSession();
  const { update } = useListParams();
  const { units, nameOf } = usePlaces(permission);
  return (
    <DataTable
      {...table}
      rows={query.data?.data}
      meta={query.data?.meta}
      isLoading={query.isPending}
      isRefreshing={query.isPlaceholderData}
      error={query.data ? null : query.error}
      onRetry={() => void query.refetch()}
      sort={null}
      onSortChange={() => undefined}
      onPageChange={(page) => update({ page: page > 1 ? page : null })}
      activeFilters={[...filters, units.length > 1 && orgNodeId && `Unit: ${nameOf(orgNodeId)}`].filter((text): text is string => Boolean(text))}
      onClearFilters={() => update({ ...clear, unit: unitId ? "all" : null })}
      onExport={exportAs && (async () => downloadCsv(`${exportAs.file}.csv`, toCsv(exportAs.headers, (await listAll(exportAs.load)).map(exportAs.row))))}
    />
  );
}

/** Numbers and dates stay on one line. */
export const Whole = ({ children }: { children: string }) => <span className="whitespace-nowrap">{children}</span>;
