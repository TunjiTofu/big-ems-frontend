"use client";

import { DownloadIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/shared/field";
import { formatFileSize } from "@/components/shared/file-upload";
import { Notice } from "@/components/shared/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsReady } from "@/hooks/use-is-ready";
import { messageOf } from "@/hooks/use-submit";
import { fileUrl } from "@/lib/api/client";
import { openOutsideFile } from "@/lib/api/files";
import type { OutsideFile } from "@/lib/api/types";
import { formatDate } from "@/lib/format";

export function OpenForm({ token }: { token: string }) {
  const isReady = useIsReady();
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<OutsideFile | null>(null);
  const [state, setState] = useState<{ isBusy: boolean; problem: string | null }>({ isBusy: false, problem: null });
  const open = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) return setState({ isBusy: false, problem: "Enter the password." });
    setState({ isBusy: true, problem: null });
    try {
      setFile((await openOutsideFile(token, password)).data);
    } catch (error) {
      setState({ isBusy: false, problem: messageOf(error) });
    }
  };
  if (file) {
    return (
      <Notice tone="success" takesFocus>
        <p className="font-medium wrap-anywhere">{file.name}</p>
        <p>{formatFileSize(file.size)}. You can download it until {formatDate(file.expiresOn)}.</p>
        <a href={fileUrl(file.downloadPath)} download={file.name} className={`${buttonVariants()} mt-3`}><DownloadIcon aria-hidden />Download</a>
      </Notice>
    );
  }
  return (
    <form noValidate onSubmit={open} className="flex flex-col gap-4">
      <p>Somebody at Babcock Investment Group shared a file with you. Enter the password they gave you.</p>
      <Field label="Password" error={state.problem}>{(control) => <Input {...control} type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />}</Field>
      <Button type="submit" disabled={!isReady || state.isBusy} className="w-fit">{state.isBusy ? "Opening…" : "Open file"}</Button>
    </form>
  );
}
