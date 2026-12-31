"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/relative-time";
import { Button } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { messageOf } from "@/hooks/use-submit";
import { restoreFile } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import type { DeletedFile } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { useFiles } from "../files-context";
import { KindIcon } from "../parts";
import { Places } from "../places";

export function RecycleBin() {
  const { page, update } = useListParams();
  const bin = useQuery({ ...queries.deletedFiles(page), placeholderData: keepPreviousData });
  const meta = bin.data?.meta;
  const columns: DataColumn<DeletedFile>[] = [
    { id: "name", header: "Name", cell: (item) => <span className="flex min-w-0 gap-2"><KindIcon kind={item.kind} /><span className="wrap-anywhere">{item.name}</span></span> },
    { id: "place", header: "Was in", cell: (item) => item.place },
    { id: "deleted", header: "Deleted", cell: (item) => <><RelativeTime value={item.deletedAt} />, by {item.deletedBy}</> },
    { id: "gone", header: "Gone for good on", cell: (item) => <span className="whitespace-nowrap">{formatDate(item.goneOn)}</span> },
    { id: "restore", header: "Restore", cell: (item) => <RestoreButton item={item} /> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Recycle bin" description={meta && <span className="flex flex-wrap items-center gap-2">Deleted files stay here for {meta.days} days. After that they are gone for good. {meta.sample && <SampleTag />}</span>} />
      <div className="grid items-start gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6">
        <Places current="bin" />
        <div className="min-w-0">
          <DataTable
            label="Deleted files" columns={columns} rows={bin.data?.data} meta={meta} rowId={({ id }) => id} isLoading={bin.isPending} isRefreshing={bin.isPlaceholderData} error={bin.data ? null : bin.error} onRetry={() => void bin.refetch()}
            sort={null} onSortChange={() => undefined} onPageChange={(next) => update({ page: next > 1 ? next : null })} empty="The recycle bin is empty."
          />
        </div>
      </div>
    </div>
  );
}

function RestoreButton({ item }: { item: DeletedFile }) {
  const client = useQueryClient();
  const { show } = useFiles();
  const [state, setState] = useState<{ isBusy: boolean; problem: string | null }>({ isBusy: false, problem: null });
  const restore = async () => {
    setState({ isBusy: true, problem: null });
    try {
      const { data } = await restoreFile(item.id);
      show({ text: `${data.name} is back in ${data.place}.` });
      await client.invalidateQueries({ queryKey: ["files"] });
    } catch (error) {
      setState({ isBusy: false, problem: messageOf(error) });
    }
  };
  return (
    <>
      <Button variant="outline" disabled={state.isBusy} aria-label={`Restore ${item.name}`} onClick={restore}>{state.isBusy ? "Restoring…" : "Restore"}</Button>
      {state.problem && <p role="alert" className="type-small text-destructive">{state.problem}</p>}
    </>
  );
}
