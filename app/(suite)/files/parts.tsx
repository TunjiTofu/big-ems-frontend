"use client";

import { FileIcon, FileSpreadsheetIcon, FileTextIcon, FolderIcon, ImageIcon, LockIcon, ShieldAlertIcon, ShieldQuestionIcon, StampIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { FileCrumb, FileItem, FileKind } from "@/lib/api/types";
import { formatRelativeTime } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import { KIND_NAMES } from "@/modules/files/rules";
import { crumbHref } from "./address";

const ICONS: Record<FileKind, typeof FileIcon> = { folder: FolderIcon, pdf: FileTextIcon, image: ImageIcon, word: FileTextIcon, excel: FileSpreadsheetIcon, other: FileIcon };
export function KindIcon({ kind, className = "size-5" }: { kind: FileKind; className?: string }) {
  const Icon = ICONS[kind];
  return <><Icon aria-hidden className={`${className} shrink-0 text-muted-foreground`} /><span className="sr-only">{KIND_NAMES[kind]}: </span></>;
}

const Mark = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <span className="type-small inline-flex items-center gap-1 font-normal text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0">{icon}{children}</span>;
/** Icons always come with words. */
export function FileMarks({ item }: { item: FileItem }) {
  const now = useNow();
  const { lock, scan } = item;
  if (!item.isShared && !lock && !item.isOfficial && (!scan || scan === "clean")) return null;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5">
      {scan === "checking" && <Mark icon={<ShieldQuestionIcon aria-hidden />}>Checking for viruses</Mark>}
      {scan === "infected" && <Mark icon={<ShieldAlertIcon aria-hidden />}><span className="text-destructive">Has a virus</span></Mark>}
      {lock && <Mark icon={<LockIcon aria-hidden />}>{lock.isMine ? "Checked out by you" : `Locked by ${lock.by}`}{now && ` since ${formatRelativeTime(lock.at, now).replace(/^Just now$/, "just now")}`}</Mark>}
      {item.isShared && <Mark icon={<UsersIcon aria-hidden />}>Shared</Mark>}
      {item.isOfficial && <Mark icon={<StampIcon aria-hidden />}>Official record</Mark>}
    </span>
  );
}

export function Breadcrumb({ crumbs, current }: { crumbs: FileCrumb[]; current?: string }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-1 text-muted-foreground">
        {crumbs.map((crumb, index) => {
          const isLast = !current && index === crumbs.length - 1;
          return (
            <li key={`${crumb.id}-${crumb.spaceId}`} className="flex min-w-0 items-center gap-1">
              {index > 0 && <span aria-hidden>›</span>}
              {isLast ? <span aria-current="page" className="inline-flex min-h-11 items-center wrap-anywhere sm:min-h-6">{crumb.name}</span> : <Link href={crumbHref(crumb)} className="inline-flex min-h-11 items-center rounded-sm wrap-anywhere text-primary hover:underline sm:min-h-6">{crumb.name}</Link>}
            </li>
          );
        })}
        {current && <li className="flex min-w-0 items-center gap-1"><span aria-hidden>›</span><span aria-current="page" className="wrap-anywhere">{current}</span></li>}
      </ol>
    </nav>
  );
}
