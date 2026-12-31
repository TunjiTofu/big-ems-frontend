"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Notice } from "@/components/shared/notice";
import { checkFile } from "@/components/shared/file-upload";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/hooks/use-submit";
import { dropUpload, finishUpload, sendParts, startUpload } from "@/lib/api/files";
import type { UploadStart } from "@/lib/api/types";
import { FILE_TYPES, MAX_FILE_MB } from "@/modules/files/rules";
import { UploadQueue } from "./upload-queue";

export type UploadPlace = { spaceId: string; folderId: string | null; /** In words, for the queue. */ name: string; /** Set to add a version to this file. */ versionOf?: string };
export type QueueEntry = { key: string; file: File; place: UploadPlace } & (
  | { state: "waiting" }
  | { state: "clash"; start: UploadStart }
  | { state: "uploading"; percent: number; isOffline: boolean }
  | { state: "done"; name: string }
  | { state: "failed"; message: string }
  /** Trying again cannot help. */
  | { state: "refused"; message: string }
);
type Flash = { text: string; undo?: () => Promise<void> };
type FilesContextValue = { queue: QueueEntry[]; upload: (files: FileList | File[], place: UploadPlace) => void; answer: (key: string, clash: "version" | "copy") => void; retry: (key: string) => void; remove: (key: string) => void; clear: () => void; show: (flash: Flash) => void };

const FilesContext = createContext<FilesContextValue | null>(null);
export function useFiles(): FilesContextValue {
  const value = useContext(FilesContext);
  if (!value) throw new Error("useFiles needs FilesProvider");
  return value;
}
const isRunning = ({ state }: QueueEntry) => state === "waiting" || state === "uploading" || state === "clash";

export function FilesProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [flash, setFlash] = useState<Flash | null>(null);
  const closeFlash = useCallback(() => setFlash(null), []);
  const client = useQueryClient();
  // Uploads finish in any order, so each change starts from the latest list.
  const latest = useRef<QueueEntry[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  /** One file at a time: on a slow line, two together finish later than one after the other. */
  const line = useRef<Promise<void>>(Promise.resolve());

  const change = useCallback((next: QueueEntry[]) => {
    latest.current = next;
    setQueue(next);
  }, []);
  const replace = useCallback((key: string, entry: QueueEntry) => change(latest.current.map((old) => (old.key === key ? entry : old))), [change]);

  const send = useCallback(async ({ key, file, place }: Pick<QueueEntry, "key" | "file" | "place">, start: UploadStart, clash: "version" | "copy" | null) => {
    const controller = controllers.current.get(key);
    if (!controller) return;
    const { signal } = controller;
    const base = { key, file, place };
    let percent = 0;
    const show = (isOffline: boolean) => !signal.aborted && replace(key, { ...base, state: "uploading", percent, isOffline });
    try {
      show(false);
      await sendParts(file, start, { signal, onProgress: (next) => { percent = next; show(false); }, onWaiting: show });
      const { data } = await finishUpload(start.id, { clash });
      if (signal.aborted) return;
      replace(key, { ...base, state: "done", name: data.name });
      void client.invalidateQueries({ queryKey: ["files"] });
    } catch (error) {
      if (!signal.aborted) replace(key, { ...base, state: "failed", message: messageOf(error) });
    }
  }, [client, replace]);

  const begin = useCallback(async ({ key, file, place }: Pick<QueueEntry, "key" | "file" | "place">) => {
    const controller = controllers.current.get(key);
    if (!controller || controller.signal.aborted) return;
    const base = { key, file, place };
    try {
      const { data } = await startUpload({ name: file.name, size: file.size, spaceId: place.spaceId, folderId: place.folderId, versionOf: place.versionOf ?? null }, { signal: controller.signal });
      // The question waits for an answer; the next file does not wait for this one.
      if (data.clash) replace(key, { ...base, state: "clash", start: data });
      else await send(base, data, null);
    } catch (error) {
      if (!controller.signal.aborted) replace(key, { ...base, state: "failed", message: messageOf(error) });
    }
  }, [replace, send]);
  const inLine = useCallback((work: () => Promise<void>) => {
    line.current = line.current.then(work, work);
  }, []);

  const value = useMemo<FilesContextValue>(() => {
    const find = (key: string) => latest.current.find((entry) => entry.key === key);
    return {
      queue,
      upload: (files, place) => {
        const added = [...files].map((file): QueueEntry => {
          const base = { key: crypto.randomUUID(), file, place };
          const problem = checkFile(file, Object.keys(FILE_TYPES), MAX_FILE_MB);
          return problem ? { ...base, state: "refused", message: problem } : { ...base, state: "waiting" };
        });
        change([...latest.current.filter(({ state }) => state !== "done"), ...added]);
        for (const entry of added) {
          if (entry.state !== "waiting") continue;
          controllers.current.set(entry.key, new AbortController());
          inLine(() => begin(entry));
        }
      },
      answer: (key, clash) => {
        const entry = find(key);
        if (entry?.state !== "clash") return;
        const { start, file, place } = entry;
        replace(key, { key, file, place, state: "waiting" });
        inLine(() => send(entry, start, clash));
      },
      retry: (key) => {
        const entry = find(key);
        if (!entry) return;
        const base = { key, file: entry.file, place: entry.place };
        controllers.current.set(key, new AbortController());
        replace(key, { ...base, state: "waiting" });
        inLine(() => begin(base));
      },
      remove: (key) => {
        const entry = find(key);
        controllers.current.get(key)?.abort();
        controllers.current.delete(key);
        if (entry?.state === "clash") dropUpload(entry.start.id);
        change(latest.current.filter((other) => other.key !== key));
      },
      clear: () => change(latest.current.filter(isRunning)),
      show: setFlash,
    };
  }, [queue, begin, change, inLine, replace, send]);

  const isBusy = queue.some(isRunning);
  useEffect(() => {
    if (!isBusy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isBusy]);

  return (
    <FilesContext value={value}>
      <div className="flex flex-col gap-4">
        {flash && <FlashMessage key={flash.text} flash={flash} onClose={closeFlash} />}
        <UploadQueue />
        {children}
      </div>
    </FilesContext>
  );
}

/** Kept as it is while uploads move on, because each new drawing would take the keyboard again. */
const FlashMessage = memo(function FlashMessage({ flash, onClose }: { flash: Flash; onClose: () => void }) {
  const [state, setState] = useState<"idle" | "working" | string>("idle");
  const { undo } = flash;
  return (
    <Notice tone="success" takesFocus>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p>{flash.text}</p>
        {undo && (
          <Button
            variant="outline" disabled={state === "working"}
            onClick={async () => {
              setState("working");
              try {
                await undo();
                onClose();
              } catch (error) {
                setState(messageOf(error));
              }
            }}
          >
            Undo
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>Close message</Button>
      </div>
      {state !== "idle" && state !== "working" && <p role="alert">{state}</p>}
    </Notice>
  );
});
