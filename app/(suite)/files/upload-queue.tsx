"use client";

import { FileIcon } from "lucide-react";
import { formatFileSize } from "@/components/shared/file-upload";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { type QueueEntry, useFiles } from "./files-context";

/** Every file on its way, with its progress and what went wrong. */
export function UploadQueue() {
  const { queue, clear } = useFiles();
  if (queue.length === 0) return null;
  const left = queue.filter(({ state }) => state !== "done").length;
  return (
    <SectionCard title="Uploads" padded={false} badge={<p role="status" className="text-muted-foreground tabular-nums">{left === 0 ? "All files have arrived." : `${queue.length - left} of ${queue.length} done`}</p>}>
      <ul className="max-h-96 divide-y overflow-y-auto border-t">{queue.map((entry) => <Entry key={entry.key} entry={entry} />)}</ul>
      {left === 0 && <div className="border-t p-2"><Button variant="ghost" onClick={clear}>Close the list</Button></div>}
    </SectionCard>
  );
}

function Entry({ entry }: { entry: QueueEntry }) {
  const { answer, retry, remove } = useFiles();
  const { key, file, state, place } = entry;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
      <FileIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 basis-52">
        <p className="wrap-anywhere">{state === "done" ? entry.name : file.name}</p>
        <Status entry={entry} />
      </div>
      {state === "clash" && (
        <div className="flex flex-wrap gap-2">
          {entry.start.clash!.canAddVersion && <Button onClick={() => answer(key, "version")}>Add as new version</Button>}
          <Button variant="outline" onClick={() => answer(key, "copy")}>Keep both</Button>
        </div>
      )}
      {state === "failed" && <Button variant="outline" aria-label={`Try again: ${file.name}`} onClick={() => retry(key)}>Try again</Button>}
      {state !== "done" && <Button variant="ghost" aria-label={`Cancel ${file.name}, to ${place.name}`} onClick={() => remove(key)}>{state === "refused" || state === "failed" ? "Remove" : "Cancel"}</Button>}
    </li>
  );
}

function Status({ entry }: { entry: QueueEntry }) {
  const muted = "type-small text-muted-foreground tabular-nums";
  switch (entry.state) {
    case "waiting":
      return <p className={muted}>Waiting, {formatFileSize(entry.file.size)}</p>;
    case "clash":
      return <p role="alert" className="type-small">{entry.start.clash!.name} is already in {entry.place.name}.{!entry.start.clash!.canAddVersion && " You cannot change it."}</p>;
    case "uploading":
      return (
        <div className={`${muted} flex flex-wrap items-center gap-2`}>
          <progress className="h-1.5 w-32 accent-primary" max={100} value={entry.percent} aria-label={`Uploading ${entry.file.name}`} />
          {entry.percent}%
          {entry.isOffline && <span role="status">The connection dropped. We go on from here when it is back.</span>}
        </div>
      );
    case "done":
      return <p className="type-small text-success-foreground">Arrived in {entry.place.name}. It is now checked for viruses.</p>;
    default:
      return <p role="alert" className="type-small text-destructive">{entry.message}</p>;
  }
}
