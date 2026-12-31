"use client";

import { CameraIcon, FileIcon, UploadIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";

export type UploadedFile = { id: string; name: string };
export type Uploader = (
  file: File,
  options: { onProgress: (percent: number) => void; signal: AbortSignal },
) => Promise<UploadedFile>;

type Entry = { key: string; file: File } & (
  | { state: "uploading"; percent: number }
  | { state: "done"; uploaded: UploadedFile }
  | { state: "failed"; message: string }
  /** Wrong type or size: trying again cannot help. */
  | { state: "refused"; message: string }
);

type FileUploadProps = {
  label: string;
  optional?: boolean;
  /** Lower case, without a dot: ["pdf", "jpg", "png"]. */
  types: string[];
  maxMegabytes: number;
  maxFiles?: number;
  upload: Uploader;
  onChange: (files: UploadedFile[]) => void;
};

const IMAGE_TYPES = ["jpg", "jpeg", "png", "webp", "heic"];
const list = new Intl.ListFormat("en-GB", { type: "disjunction" });

export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function checkFile(file: Pick<File, "name" | "size">, types: string[], maxMegabytes: number): string | null {
  const type = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!types.includes(type)) return `This type of file is not accepted. Choose ${list.format(types.map((item) => item.toUpperCase()))}.`;
  if (file.size > maxMegabytes * 1024 * 1024) return `This file is ${formatFileSize(file.size)}. Choose one up to ${maxMegabytes} MB.`;
  if (file.size === 0) return "This file is empty. Choose another one.";
  return null;
}

export function FileUpload({ label, optional, types, maxMegabytes, maxFiles = 5, upload, onChange }: FileUploadProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const latest = useRef<Entry[]>([]);
  const uploads = useRef(new Map<string, AbortController>());
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const labelId = useId();
  const limitsId = useId();

  useEffect(() => {
    const running = uploads.current;
    return () => running.forEach((controller) => controller.abort());
  }, []);

  // Uploads finish in any order, so each change starts from the latest list.
  const change = (next: Entry[]) => {
    const wasDone = latest.current.filter((entry) => entry.state === "done").length;
    latest.current = next;
    setEntries(next);
    const done = next.flatMap((entry) => (entry.state === "done" ? [entry.uploaded] : []));
    if (done.length !== wasDone) onChange(done);
  };
  const replace = (key: string, entry: Entry) =>
    change(latest.current.map((current) => (current.key === key ? entry : current)));

  const start = async (key: string, file: File) => {
    const controller = new AbortController();
    uploads.current.set(key, controller);
    replace(key, { key, file, state: "uploading", percent: 0 });
    try {
      const uploaded = await upload(file, {
        signal: controller.signal,
        onProgress: (percent) => !controller.signal.aborted && replace(key, { key, file, state: "uploading", percent }),
      });
      if (!controller.signal.aborted) replace(key, { key, file, state: "done", uploaded });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof ApiError ? error.message : "The upload stopped. Check your connection and try again.";
      replace(key, { key, file, state: "failed", message });
    } finally {
      uploads.current.delete(key);
    }
  };

  const add = (files: FileList | null) => {
    const room = maxFiles - latest.current.length;
    const added = [...(files ?? [])].slice(0, room).map((file): Entry => {
      const problem = checkFile(file, types, maxMegabytes);
      const base = { key: crypto.randomUUID(), file };
      return problem ? { ...base, state: "refused", message: problem } : { ...base, state: "uploading", percent: 0 };
    });
    change([...latest.current, ...added]);
    for (const entry of added) if (entry.state === "uploading") void start(entry.key, entry.file);
  };
  const remove = (key: string) => {
    uploads.current.get(key)?.abort();
    change(latest.current.filter((entry) => entry.key !== key));
    fileInput.current?.focus();
  };

  const takesPhotos = types.some((type) => IMAGE_TYPES.includes(type));
  const isFull = entries.length >= maxFiles;
  const inputProps = {
    type: "file",
    tabIndex: -1,
    "aria-hidden": true,
    className: "hidden",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      add(event.target.files);
      event.target.value = "";
    },
  } as const;

  return (
    <div role="group" aria-labelledby={labelId} aria-describedby={limitsId} className="flex flex-col gap-2">
      <p id={labelId} className="font-medium">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </p>
      <p id={limitsId} className="type-small text-muted-foreground">
        {list.format(types.map((type) => type.toUpperCase()))}, up to {maxMegabytes} MB each. {maxFiles === 1 ? "One file." : `Up to ${maxFiles} files.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <input ref={fileInput} {...inputProps} multiple={maxFiles > 1} accept={types.map((type) => `.${type}`).join(",")} />
        <Button variant="outline" disabled={isFull} onClick={() => fileInput.current?.click()}>
          <UploadIcon aria-hidden />
          Choose {maxFiles === 1 ? "file" : "files"}
        </Button>
        {takesPhotos && (
          <>
            <input ref={cameraInput} {...inputProps} accept="image/*" capture="environment" />
            <Button variant="outline" disabled={isFull} className="hidden pointer-coarse:inline-flex" onClick={() => cameraInput.current?.click()}>
              <CameraIcon aria-hidden />
              Take photo
            </Button>
          </>
        )}
      </div>
      {entries.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border bg-card">
          {entries.map((entry) => (
            <li key={entry.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
              <FileIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1 basis-40">
                <p className="break-all">{entry.file.name}</p>
                <EntryStatus entry={entry} />
              </div>
              {entry.state === "failed" && (
                <Button variant="outline" aria-label={`Try again: ${entry.file.name}`} onClick={() => start(entry.key, entry.file)}>Try again</Button>
              )}
              <Button variant="ghost" aria-label={`Remove ${entry.file.name}`} onClick={() => remove(entry.key)}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EntryStatus({ entry }: { entry: Entry }) {
  switch (entry.state) {
    case "uploading":
      return (
        <div className="type-small flex items-center gap-2 text-muted-foreground tabular-nums">
          <progress className="h-1.5 w-32 accent-primary" max={100} value={entry.percent} aria-label={`Uploading ${entry.file.name}`} />
          {entry.percent}%
        </div>
      );
    case "done":
      return <p role="status" className="type-small text-success-foreground">Uploaded, {formatFileSize(entry.file.size)}</p>;
    case "failed":
    case "refused":
      return <p role="alert" className="type-small text-destructive">{entry.message}</p>;
  }
}
