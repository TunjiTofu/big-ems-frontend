"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";
import { DetailsList } from "@/components/shared/details-list";
import { formatFileSize } from "@/components/shared/file-upload";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { Timeline } from "@/components/shared/timeline";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/field";
import { messageOf } from "@/hooks/use-submit";
import { checkOutFile, commentOnFile, deleteFile, downloadUrl, releaseFile, removeOutsideLink, restoreFile, restoreVersion, unlinkRecord } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import type { FileAction, FileDetail, ItemResponse } from "@/lib/api/types";
import { formatDate, formatNumber } from "@/lib/format";
import { KIND_NAMES, LEVEL_NAMES, extensionOf } from "@/modules/files/rules";
import { crumbHref } from "../../address";
import { LinkDialog, MoveDialog, OutsideLinkDialog, RenameDialog, ShareDialog, TagsDialog } from "../../dialogs";
import { useFiles } from "../../files-context";
import { Breadcrumb, FileMarks } from "../../parts";
import { Preview } from "./preview";

export function FileScreen({ id }: { id: string }) {
  const file = useQuery({ ...queries.file(id), refetchInterval: ({ state }) => (state.data?.data.scan === "checking" ? 2_000 : false) });
  return <QueryView query={file} skeleton={<DetailSkeleton />}>{({ data }) => <Loaded file={data} />}</QueryView>;
}

type Open = "rename" | "move" | "tags" | "link" | "share" | "outside" | null;

function Loaded({ file }: { file: FileDetail }) {
  const client = useQueryClient();
  const router = useRouter();
  const { show } = useFiles();
  const [open, setOpen] = useState<Open>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const can = (action: FileAction) => file.actions.includes(action);
  const close = () => setOpen(null);
  const refresh = () => void client.invalidateQueries({ queryKey: ["files"] });
  const done = (text: string) => {
    close();
    show({ text });
    refresh();
  };
  /** Does one thing at once and shows the file as the API now has it. */
  const run = async (action: () => Promise<ItemResponse<FileDetail>>, text: string) => {
    setFailure(null);
    try {
      client.setQueryData(queries.file(file.id).queryKey, await action());
      show({ text });
      void client.invalidateQueries({ queryKey: ["files", "list"] });
    } catch (error) {
      setFailure(messageOf(error));
    }
  };
  const remove = async () => {
    setFailure(null);
    try {
      const { data } = await deleteFile(file.id);
      show({
        text: `${file.name} is in the recycle bin. It stays there for ${data.days} days.`,
        undo: async () => {
          await restoreFile(file.id);
          await client.invalidateQueries({ queryKey: ["files"] });
          router.push(`/files/item/${file.id}`);
        },
      });
      router.push(crumbHref(file.crumbs.at(-1)!));
      void client.invalidateQueries({ queryKey: ["files", "list"] });
      void client.invalidateQueries({ queryKey: ["files", "bin"] });
    } catch (error) {
      setFailure(messageOf(error));
    }
  };
  const { lock } = file;
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb crumbs={file.crumbs} current={file.name} />
      <PageHeader
        title={file.name}
        status={<FileMarks item={file} />}
        primaryAction={can("download") && <a href={downloadUrl(file.id)} download={file.name} className={buttonVariants()}><DownloadIcon aria-hidden />Download</a>}
        menu={[
          ...(can("check_out") ? [{ label: "Check out", onSelect: () => void run(() => checkOutFile(file.id), "The file is yours to change. Nobody else can change it until you release it.") }] : []),
          ...(can("share") ? [{ label: "Share", onSelect: () => setOpen("share") }] : []),
          ...(can("rename") ? [{ label: "Rename", onSelect: () => setOpen("rename") }] : []),
          ...(can("move") ? [{ label: "Move", onSelect: () => setOpen("move") }] : []),
          ...(can("tag") ? [{ label: "Change tags", onSelect: () => setOpen("tags") }] : []),
          ...(can("link") ? [{ label: "Link a record", onSelect: () => setOpen("link") }] : []),
          ...(can("delete") && !file.official ? [{ label: "Delete", destructive: true, onSelect: () => void remove() }] : []),
        ]}
      />
      {failure && <p role="alert" className="rounded-lg bg-danger p-3 text-danger-foreground">{failure}</p>}
      {file.isOversight && <Notice tone="info">This file is private to {file.owner.name}. BIG-EMS has written down that you opened it, and the owner can see that.</Notice>}
      {file.scan === "infected" && <Notice tone="warning">This file has a virus, so nobody can download it. Delete it, and upload a clean copy.</Notice>}
      {lock && (
        <Notice tone={lock.isMine ? "info" : "warning"}>
          <p>{lock.isMine ? "You checked this file out. Download it, change it, and add your new version. Adding it releases the file." : <>Locked by {lock.by} since <RelativeTime value={lock.at} />. You can still open and download it.</>}</p>
          {can("release") && <Button variant="outline" className="mt-2" onClick={() => void run(() => releaseFile(file.id), "The file is released. Others can change it again.")}>{lock.isMine ? "Release without a new version" : `Release it for ${lock.by}`}</Button>}
        </Notice>
      )}
      {file.official && <Notice tone="info">This is an official record. {file.official.reason} It cannot be deleted before {formatDate(file.official.keepUntil)}.</Notice>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <Preview key={file.versions[0]?.id} file={file} />
          <Comments file={file} canComment={can("comment")} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <SectionCard title="Details">
            <DetailsList
              rows={[
                ["Kind", `${KIND_NAMES[file.kind]}${file.kind === "other" ? ` (${extensionOf(file.name).toUpperCase()})` : ""}`], ["Owner", file.owner.name], ["Where", file.place], ["Size", file.size !== null && formatFileSize(file.size)], ["Last change", <RelativeTime key="at" value={file.updatedAt} />],
                ["Tags", file.tags.join(", ")], ["You can", LEVEL_NAMES[file.level]],
              ]}
            />
          </SectionCard>
          <SectionCard title="Who has access">
            <div className="flex flex-col gap-3">
              <ul className="divide-y">
                {file.access.map((entry) => (
                  <li key={entry.id} className="flex items-baseline justify-between gap-3 py-2 first:pt-0">
                    <span className="min-w-0 break-words">{entry.name}{(entry.from || entry.endDate) && <span className="type-small block text-muted-foreground">{[entry.from && `Through the folder ${entry.from}`, entry.endDate && `Until ${formatDate(entry.endDate)}`].filter(Boolean).join(". ")}</span>}</span>
                    <span className="shrink-0 text-muted-foreground">{entry.kind === "owner" ? "Owner" : LEVEL_NAMES[entry.level]}</span>
                  </li>
                ))}
              </ul>
              {can("share") && <Button variant="outline" className="w-fit" onClick={() => setOpen("share")}>Share</Button>}
            </div>
          </SectionCard>
          {can("share_outside") && <OutsideLinks file={file} onAdd={() => setOpen("outside")} onRemove={(linkId) => void run(() => removeOutsideLink(file.id, linkId), "The link no longer works.")} />}
          <Versions file={file} canAdd={can("new_version")} onRestore={(versionId, number) => void run(() => restoreVersion(file.id, versionId), `Version ${number} is in use again.`)} />
          <SectionCard title="Linked records">
            <div className="flex flex-col gap-3">
              {file.links.length === 0 ? <p className="text-muted-foreground">No record is linked to this file.</p> : (
                <ul className="divide-y">
                  {file.links.map((link) => (
                    <li key={link.id} className="flex items-center justify-between gap-3">
                      <Link href={link.href} className="inline-flex min-h-11 min-w-0 items-center rounded-sm break-words text-primary hover:underline sm:min-h-9">{link.name}</Link>
                      {can("link") && <Button variant="ghost" aria-label={`Remove the link to ${link.name}`} onClick={() => void run(() => unlinkRecord(file.id, link.id), "The link is removed.")}>Remove</Button>}
                    </li>
                  ))}
                </ul>
              )}
              {can("link") && <Button variant="outline" className="w-fit" onClick={() => setOpen("link")}>Link a record</Button>}
            </div>
          </SectionCard>
          <SectionCard title="Activity"><Timeline events={file.activity} /></SectionCard>
        </div>
      </div>
      {open === "rename" && <RenameDialog item={file} onClose={close} onDone={done} />}
      {open === "move" && <MoveDialog item={file} onClose={close} onDone={done} />}
      {open === "tags" && <TagsDialog item={file} onClose={close} onDone={done} />}
      {open === "link" && <LinkDialog item={file} onClose={close} onDone={done} />}
      {open === "share" && <ShareDialog item={file} onClose={close} onDone={done} />}
      {open === "outside" && <OutsideLinkDialog item={file} onClose={close} onDone={done} />}
    </div>
  );
}

function Versions({ file, canAdd, onRestore }: { file: FileDetail; canAdd: boolean; onRestore: (id: string, number: number) => void }) {
  const { upload } = useFiles();
  const input = useRef<HTMLInputElement>(null);
  return (
    <SectionCard title="Versions">
      <div className="flex flex-col gap-3">
        <ul className="divide-y">
          {file.versions.map((version) => (
            <li key={version.id} className="flex flex-col gap-1 py-2 first:pt-0">
              <p className="flex flex-wrap items-baseline gap-x-2"><span className="font-medium">Version {version.number}</span>{version.isCurrent && <span className="type-small text-muted-foreground">In use</span>}<span className="type-small text-muted-foreground">{formatFileSize(version.size)}</span></p>
              <p className="type-small text-muted-foreground">{version.by}, <RelativeTime value={version.at} /></p>
              {version.note && <p className="break-words">{version.note}</p>}
              {!version.isCurrent && version.scan === "clean" && (
                <div className="flex flex-wrap gap-2">
                  <a href={downloadUrl(file.id, version.id)} download={file.name} className={buttonVariants({ variant: "ghost" })} aria-label={`Download version ${version.number}`}>Download</a>
                  {file.actions.includes("restore_version") && <Button variant="ghost" aria-label={`Use again: version ${version.number}`} onClick={() => onRestore(version.id, version.number)}>Use again</Button>}
                </div>
              )}
            </li>
          ))}
        </ul>
        {canAdd && (
          <>
            <input
              ref={input} type="file" tabIndex={-1} aria-hidden className="hidden" accept={`.${extensionOf(file.name)}`} aria-label="New version"
              onChange={(event) => {
                if (event.target.files?.length) upload(event.target.files, { spaceId: "me", folderId: null, name: file.place, versionOf: file.id });
                event.target.value = "";
              }}
            />
            <Button variant="outline" className="w-fit" onClick={() => input.current?.click()}>Add a new version</Button>
          </>
        )}
      </div>
    </SectionCard>
  );
}

function Comments({ file, canComment }: { file: FileDetail; canComment: boolean }) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  const [state, setState] = useState<{ isBusy: boolean; problem: string | null }>({ isBusy: false, problem: null });
  const send = async () => {
    if (!text.trim()) return setState({ isBusy: false, problem: "Write a comment." });
    setState({ isBusy: true, problem: null });
    try {
      client.setQueryData(queries.file(file.id).queryKey, await commentOnFile(file.id, text.trim()));
      setText("");
      setState({ isBusy: false, problem: null });
    } catch (error) {
      setState({ isBusy: false, problem: messageOf(error) });
    }
  };
  if (file.comments.length === 0 && !canComment) return null;
  return (
    <SectionCard title="Comments" badge={file.comments.length > 0 && <span className="text-muted-foreground tabular-nums">{formatNumber(file.comments.length)}</span>}>
      <div className="flex flex-col gap-4">
        <ul aria-live="polite" className="flex flex-col gap-3 empty:hidden">
          {file.comments.map((comment) => (
            <li key={comment.id} className="rounded-lg bg-muted p-3"><p className="type-small text-muted-foreground"><span className="font-medium text-foreground">{comment.by}</span>, <RelativeTime value={comment.at} /></p><p className="mt-1 break-words whitespace-pre-line">{comment.text}</p></li>
          ))}
        </ul>
        {canComment && (
          <form noValidate onSubmit={(event) => { event.preventDefault(); void send(); }} className="flex flex-col gap-3">
            <Field label="Add a comment" error={state.problem}>{(control) => <Textarea {...control} value={text} onChange={(event) => setText(event.target.value)} />}</Field>
            <Button type="submit" variant="outline" disabled={state.isBusy} className="w-fit">{state.isBusy ? "Adding…" : "Add comment"}</Button>
          </form>
        )}
      </div>
    </SectionCard>
  );
}

function OutsideLinks({ file, onAdd, onRemove }: { file: FileDetail; onAdd: () => void; onRemove: (id: string) => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  let content: ReactNode = <p className="text-muted-foreground">Nobody outside BIG can open this file.</p>;
  if (file.outsideLinks.length > 0) {
    content = (
      <ul className="divide-y">
        {file.outsideLinks.map((link) => (
          <li key={link.id} className="flex flex-col gap-1 py-2 first:pt-0">
            <p>Until {formatDate(link.expiresOn)}. Opened {formatNumber(link.opened)} {link.opened === 1 ? "time" : "times"}.</p>
            <p className="type-small text-muted-foreground">Made by {link.by}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${link.address}`).then(() => setCopied(link.id), () => setCopied(null))}>Copy link</Button>
              <Button variant="ghost" onClick={() => onRemove(link.id)}>Remove link</Button>
            </div>
            <p role="status" className="type-small">{copied === link.id && "Copied. Send the password in another way."}</p>
          </li>
        ))}
      </ul>
    );
  }
  return <SectionCard title="People outside BIG"><div className="flex flex-col gap-3">{content}<Button variant="outline" className="w-fit" onClick={onAdd}>Make a link</Button></div></SectionCard>;
}
