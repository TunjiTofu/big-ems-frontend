"use client";

import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/api/files";
import type { Attachment } from "@/lib/api/types";
import { FileUpload } from "./file-upload";

type AttachmentsFieldProps = {
  id: string;
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string;
  maxFiles?: number;
  /** Files from a draft or a returned request. Give it a new `key` to start again from others. */
  initial: Attachment[];
  onChange: (files: Attachment[]) => void;
};

/** The files of a form: those it already had, which can be removed, and those added now. */
export function AttachmentsField({ id, label, optional, hint, error, maxFiles = 3, initial, onChange }: AttachmentsFieldProps) {
  const [kept, setKept] = useState(initial);
  // An upload can finish after a file was removed, so each change starts from the latest lists.
  const latest = useRef({ kept: initial, added: [] as Attachment[] });
  const change = (next: Partial<{ kept: Attachment[]; added: Attachment[] }>) => {
    latest.current = { ...latest.current, ...next };
    onChange([...latest.current.kept, ...latest.current.added]);
  };
  return (
    <div id={id} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      {kept.length > 0 && (
        <ul aria-label={`${label}: already added`} className="divide-y rounded-lg border bg-card">
          {kept.map((file) => (
            <li key={file.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
              <span className="min-w-0 break-all">{file.name}</span>
              <Button
                variant="ghost"
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  const rest = latest.current.kept.filter((item) => item.id !== file.id);
                  setKept(rest);
                  change({ kept: rest });
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <FileUpload label={label} optional={optional} types={["pdf", "jpg", "png"]} maxMegabytes={10} maxFiles={maxFiles} upload={uploadFile} onChange={(added) => change({ added })} />
      {hint && <p className="type-small text-muted-foreground">{hint}</p>}
      {error && <p className="type-small text-destructive">{error}</p>}
    </div>
  );
}
