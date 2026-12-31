"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2Icon, ClockIcon, FolderUserIcon, Trash2Icon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatFileSize } from "@/components/shared/file-upload";
import { Field } from "@/components/shared/field";
import { SampleTag } from "@/components/shared/notice";
import { SearchSelect } from "@/components/shared/search-select";
import { queries } from "@/lib/api/queries";
import type { FileSpace } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { spaceHref } from "./address";

/** The left column: everywhere a person's files can be. Phones get a list to choose from instead. */
export function Places({ current }: { current: string | null }) {
  const router = useRouter();
  const spaces = useQuery(queries.fileSpaces()).data?.data ?? [];
  const places = [
    { value: "me", label: "My files", href: "/files", Icon: FolderUserIcon },
    { value: "shared", label: "Shared with me", href: "/files?view=shared", Icon: UsersIcon },
    { value: "recent", label: "Recent files", href: "/files?view=recent", Icon: ClockIcon },
    ...spaces.filter(({ id }) => id !== "me").map(({ id, name }) => ({ value: id, label: name, href: spaceHref(id), Icon: Building2Icon })),
    { value: "bin", label: "Recycle bin", href: "/files/bin", Icon: Trash2Icon },
  ];
  const open = spaces.find(({ id }) => id === current);
  return (
    <div className="flex flex-col gap-3 lg:rounded-lg lg:border lg:bg-card lg:p-2">
      <div className="lg:hidden">
        <Field label="Place">
          {(control) => <SearchSelect {...control} placeholder="Choose a place" options={places} value={current ?? ""} onChange={(next) => { const place = places.find(({ value }) => value === next); if (place) router.push(place.href); }} />}
        </Field>
      </div>
      <nav aria-label="Places" className="max-lg:hidden">
        <ul className="flex flex-col gap-0.5">
          {places.map(({ value, label, href, Icon }) => (
            <li key={value}>
              <Link href={href} aria-current={value === current ? "page" : undefined} className={cn("flex min-h-9 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted", value === current && "bg-accent font-medium text-primary")}>
                <Icon aria-hidden className="size-4 shrink-0" /><span className="min-w-0 break-words">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {open && <Room space={open} />}
    </div>
  );
}

function Room({ space: { used, limit, sample, name } }: { space: FileSpace }) {
  return (
    <div className="type-small flex flex-col gap-1 text-muted-foreground lg:border-t lg:p-2 lg:pt-3">
      <progress className="h-1.5 w-full accent-primary" max={limit || 1} value={Math.min(used, limit)} aria-label={`Room used in ${name}`} />
      <p className="flex flex-wrap items-center gap-x-2">{formatFileSize(used)} of {limit >= 1024 ** 3 ? `${Number((limit / 1024 ** 3).toFixed(1))} GB` : formatFileSize(limit)} used {sample && <SampleTag />}</p>
    </div>
  );
}
