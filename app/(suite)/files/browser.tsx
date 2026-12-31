"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, LayoutGridIcon, ListIcon, SearchIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { Field } from "@/components/shared/field";
import { formatFileSize } from "@/components/shared/file-upload";
import { FilterRow, FilterSelect } from "@/components/shared/list-filters";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/relative-time";
import { EmptyState } from "@/components/shared/states";
import { Pagination } from "@/components/shared/pagination";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsReady } from "@/hooks/use-is-ready";
import { useListParams } from "@/hooks/use-list-params";
import { deleteFile, restoreFile } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import type { FileItem, FileKind, FileQuery } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { FILE_TYPES, KIND_NAMES } from "@/modules/files/rules";
import { crumbHref, itemHref, spaceHref } from "./address";
import { DeleteDialog } from "./delete-dialog";
import { MoveDialog, NewFolderDialog, RenameDialog, ShareDialog } from "./dialogs";
import { type UploadPlace, useFiles } from "./files-context";
import { Breadcrumb, FileMarks, KindIcon } from "./parts";
import { Places } from "./places";
import { readFileQuery } from "./read-query";

const TITLES = { shared: "Shared with me", recent: "Recent files", search: "Search results" } as const;
type Open = "folder" | "rename" | "move" | "share" | "delete" | null;

export function FileBrowser({ folderId }: { folderId?: string }) {
  const { params, page, sort, update } = useListParams();
  const { can, me } = useSession();
  const query: FileQuery = readFileQuery(params, folderId);
  const files = useQuery({
    ...queries.files(query), placeholderData: keepPreviousData,
    // The virus check ends by itself, so look again while one is running.
    refetchInterval: ({ state }) => (state.data?.data.some(({ scan }) => scan === "checking") ? 2_000 : false),
  });
  const client = useQueryClient();
  const router = useRouter();
  const { upload, show } = useFiles();
  const [open, setOpen] = useState<Open>(null);
  const [isOver, setIsOver] = useState(false);
  const isGrid = params.get("show") === "grid";
  const view = query.view ?? "folder";
  const meta = files.data?.meta;
  const crumbs = view === "folder" ? (meta?.crumbs ?? []) : [];
  const title = view === "folder" ? (crumbs.at(-1)?.name ?? "Files") : TITLES[view];
  const place: UploadPlace | null = view === "folder" && meta?.canAdd ? { spaceId: query.space ?? "me", folderId: folderId ?? null, name: title } : null;
  const isPrivateOfOther = view === "folder" && Boolean(query.space?.startsWith("me:") && query.space !== `me:${me.id}`);
  const folder = folderId && meta?.folder ? { id: folderId, name: title, kind: "folder" as const, actions: meta.folder.actions } : null;
  const has = (action: string) => folder?.actions.some((other) => other === action) ?? false;
  const close = () => setOpen(null);
  const done = (text: string) => {
    close();
    show({ text });
    void client.invalidateQueries({ queryKey: ["files"] });
  };
  const rows = files.data?.data;
  return (
    <div
      onDragOver={(event) => {
        if (!place || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setIsOver(false)}
      onDrop={(event) => {
        setIsOver(false);
        if (!place || event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        upload(event.dataTransfer.files, place);
      }}
      className={cn("flex flex-col gap-4 rounded-lg outline-offset-8", isOver && "outline-2 outline-dashed outline-primary")}
    >
      <PageHeader
        title={title}
        primaryAction={place && <UploadButtons place={place} />}
        menu={[
          ...(place ? [{ label: "New folder", onSelect: () => setOpen("folder") }] : []),
          ...(has("share") ? [{ label: "Share this folder", onSelect: () => setOpen("share") }] : []),
          ...(has("rename") ? [{ label: "Rename this folder", onSelect: () => setOpen("rename") }] : []),
          ...(has("move") ? [{ label: "Move this folder", onSelect: () => setOpen("move") }] : []),
          ...(has("delete") ? [{ label: "Delete this folder", destructive: true, onSelect: () => setOpen("delete") }] : []),
        ]}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6">
        {can("file.view") && <Places current={view === "folder" ? (crumbs[0]?.spaceId ?? null) : view} />}
        <div className="flex min-w-0 flex-col gap-4 lg:only:col-span-2">
          {isPrivateOfOther && <Notice tone="info">These files are private. BIG-EMS writes down every file you open, and the owner can see it.</Notice>}
          {crumbs.length > 1 && <Breadcrumb crumbs={crumbs} />}
          {can("file.view") && <SearchBox key={query.search ?? ""} initial={query.search ?? ""} />}
          <FilterRow>
            <FilterSelect label="Kind of file" value={query.kind ?? ""} options={[{ value: "", label: "All kinds" }, ...Object.entries(KIND_NAMES).map(([value, label]) => ({ value, label }))]} onChange={(kind) => update({ kind })} />
            <ShowAs isGrid={isGrid} onChange={(next) => update({ show: next ? "grid" : null, page: page > 1 ? page : null }, { replace: true })} />
          </FilterRow>
          {view === "search" && !query.search ? (
            <EmptyState>Type a word from the name, a tag or the text of a document.</EmptyState>
          ) : isGrid && rows && rows.length > 0 ? (
            <div className="flex flex-col gap-3"><Grid rows={rows} isRefreshing={files.isPlaceholderData} />{meta && <Pagination meta={meta} onPageChange={(next) => update({ page: next > 1 ? next : null })} />}</div>
          ) : (
            <DataTable
              label={title} columns={view === "folder" ? COLUMNS : WITH_PLACE} rows={rows} meta={meta} rowId={({ id }) => id} rowHref={itemHref}
              isLoading={files.isPending} isRefreshing={files.isPlaceholderData} error={files.data ? null : files.error} onRetry={() => void files.refetch()}
              sort={sort} onSortChange={(next) => update({ sort: next })} onPageChange={(next) => update({ page: next > 1 ? next : null })}
              activeFilters={[query.search && `“${query.search}”`, query.kind && KIND_NAMES[query.kind as FileKind]].filter((text): text is string => Boolean(text))}
              onClearFilters={() => update({ kind: null, search: null })}
              empty={view === "shared" ? "Nobody has shared a file with you yet." : view === "recent" ? "You have no files yet." : place ? "Nothing here yet. Choose Upload, or drop files on this page." : "Nothing here yet."}
            />
          )}
        </div>
      </div>
      {open === "folder" && place && <NewFolderDialog place={place} onClose={close} onDone={done} />}
      {folder && open === "rename" && <RenameDialog item={folder} onClose={close} onDone={done} />}
      {folder && open === "move" && <MoveDialog item={folder} onClose={close} onDone={done} />}
      {folder && open === "share" && <ShareDialog item={folder} onClose={close} onDone={done} />}
      {folder && (
        <DeleteDialog
          item={folder} open={open === "delete"} onOpenChange={(isOpen) => setOpen(isOpen ? "delete" : null)}
          onDelete={async () => {
            const { data } = await deleteFile(folder.id);
            show({ text: `${folder.name} is in the recycle bin. It stays there for ${data.days} days.`, undo: async () => { await restoreFile(folder.id); await client.invalidateQueries({ queryKey: ["files"] }); router.push(`/files/${folder.id}`); } });
            router.push(crumbs.length > 1 ? crumbHref(crumbs[crumbs.length - 2]) : "/files");
            void client.invalidateQueries({ queryKey: ["files", "list"] });
          }}
        />
      )}
    </div>
  );
}

const ItemName = ({ item }: { item: FileItem }) => (
  <span className="flex min-w-0 gap-2">
    <KindIcon kind={item.kind} />
    <span className="flex min-w-0 flex-col gap-0.5"><span className="wrap-anywhere">{item.name}</span><FileMarks item={item} /></span>
  </span>
);
const COLUMNS: DataColumn<FileItem>[] = [
  { id: "name", header: "Name", sortable: true, cell: (item) => <ItemName item={item} /> },
  { id: "owner", header: "Owner", sortable: true, cell: (item) => item.owner.name },
  { id: "updatedAt", header: "Last change", sortable: true, cell: (item) => <span className="relative z-10 whitespace-nowrap"><RelativeTime value={item.updatedAt} /></span> },
  { id: "size", header: "Size", sortable: true, align: "right", cell: (item) => <span className="whitespace-nowrap">{item.size === null ? "Folder" : formatFileSize(item.size)}</span> },
];
const WITH_PLACE: DataColumn<FileItem>[] = [COLUMNS[0], { id: "place", header: "Where", cell: (item) => item.place }, ...COLUMNS.slice(1)];

function Grid({ rows, isRefreshing }: { rows: FileItem[]; isRefreshing: boolean }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4", isRefreshing && "opacity-60")}>
      {rows.map((item) => (
        <li key={item.id} className="relative flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-4 hover:bg-accent/50">
          <KindIcon kind={item.kind} className="size-8" />
          <Link href={itemHref(item)} className="line-clamp-3 font-medium wrap-anywhere text-primary outline-none after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:after:outline-2">{item.name}</Link>
          <FileMarks item={item} />
          <p className="type-small mt-auto text-muted-foreground">{item.size === null ? "Folder" : formatFileSize(item.size)}</p>
        </li>
      ))}
    </ul>
  );
}

function ShowAs({ isGrid, onChange }: { isGrid: boolean; onChange: (isGrid: boolean) => void }) {
  return (
    <div role="group" aria-label="Show as" className="flex gap-1 self-end max-sm:col-span-full sm:ml-auto">
      <Button variant={isGrid ? "ghost" : "outline"} aria-pressed={!isGrid} onClick={() => onChange(false)}><ListIcon aria-hidden />List</Button>
      <Button variant={isGrid ? "outline" : "ghost"} aria-pressed={isGrid} onClick={() => onChange(true)}><LayoutGridIcon aria-hidden />Grid</Button>
    </div>
  );
}

/** Looks everywhere the person may look, whatever folder is open. */
export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const [text, setText] = useState(initial);
  const search = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) router.push(`/files?view=search&search=${encodeURIComponent(text.trim())}`);
  };
  return (
    <form role="search" onSubmit={search} className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Field label="Search all my files">
          {(control) => <Input {...control} type="search" autoComplete="off" placeholder="Name, tag or words" value={text} onChange={(event) => setText(event.target.value)} />}
        </Field>
      </div>
      <Button type="submit" variant="outline"><SearchIcon aria-hidden />Search</Button>
      {initial && <Link href={spaceHref("me")} className="inline-flex min-h-11 items-center rounded-sm text-primary hover:underline sm:min-h-9">Clear</Link>}
    </form>
  );
}

const ACCEPT = Object.keys(FILE_TYPES).map((type) => `.${type}`).join(",");
function UploadButtons({ place }: { place: UploadPlace }) {
  const { upload } = useFiles();
  const files = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const isReady = useIsReady();
  const input = {
    type: "file", tabIndex: -1, "aria-hidden": true, className: "hidden",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      if (event.target.files?.length) upload(event.target.files, place);
      event.target.value = "";
    },
  } as const;
  return (
    <>
      <input ref={files} {...input} multiple accept={ACCEPT} />
      <input ref={camera} {...input} accept="image/*" capture="environment" />
      <Button variant="outline" size="icon" aria-label="Take a photo and upload it" disabled={!isReady} className="hidden pointer-coarse:inline-flex" onClick={() => camera.current?.click()}><CameraIcon aria-hidden /></Button>
      <Button disabled={!isReady} onClick={() => files.current?.click()}><UploadIcon aria-hidden />Upload</Button>
    </>
  );
}
