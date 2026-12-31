"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import { formatFileSize } from "@/components/shared/file-upload";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState, Skeleton } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { previewUrl } from "@/lib/api/files";
import type { FileDetail } from "@/lib/api/types";

/** The PDF viewer is heavy, so it is fetched only for a file that needs it. */
const PdfPages = dynamic(() => import("./pdf-pages"), { ssr: false, loading: () => <Loading /> });
const Loading = () => <div role="status"><span className="sr-only">Loading the preview</span><Skeleton className="h-96 rounded-lg" /></div>;

type Connection = { saveData?: boolean; effectiveType?: string };
/** On a slow or paid-for line, a person decides whether the preview is worth the wait. */
const isSlow = () => {
  const { connection } = navigator as Navigator & { connection?: Connection };
  return Boolean(connection?.saveData || /2g|3g/.test(connection?.effectiveType ?? ""));
};
const never = () => () => undefined;

export function Preview({ file }: { file: FileDetail }) {
  const waits = useSyncExternalStore(never, isSlow, () => true);
  const [isWanted, setIsWanted] = useState(false);
  const { preview, scan } = file;
  return (
    <SectionCard title="Preview">
      {scan === "checking" ? (
        <p role="status" className="py-10 text-center">Checking for viruses. You can open the file when this is done.</p>
      ) : !preview ? (
        <EmptyState>{scan === "infected" ? "This file cannot be shown, because it has a virus." : "BIG-EMS cannot show this kind of file. Download it to open it."}</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {waits && !isWanted ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p>Your connection looks slow. The preview is {formatFileSize(file.size ?? 0)}.</p>
              <Button variant="outline" onClick={() => setIsWanted(true)}>Show the preview</Button>
            </div>
          ) : preview.kind === "image" ? (
            <Picture file={file} />
          ) : (
            <PdfPages url={previewUrl(file.id)} name={file.name} />
          )}
          {preview.text && (
            <details className="rounded-lg border">
              <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium sm:min-h-9">Read it as plain text</summary>
              <p className="max-h-96 overflow-y-auto border-t p-3 break-words whitespace-pre-line">{preview.text}</p>
            </details>
          )}
        </div>
      )}
    </SectionCard>
  );
}

function Picture({ file }: { file: FileDetail }) {
  const [hasFailed, setHasFailed] = useState(false);
  if (hasFailed) return <EmptyState>The picture could not be shown. Download it to open it.</EmptyState>;
  // A private address that needs the session cookie, so Next.js cannot make smaller copies of it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={previewUrl(file.id)} alt={file.name} onError={() => setHasFailed(true)} className="mx-auto max-h-[70vh] max-w-full rounded-lg border" />;
}
