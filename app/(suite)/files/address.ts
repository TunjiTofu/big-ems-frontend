import type { FileCrumb, FileItem } from "@/lib/api/types";

export const spaceHref = (id: string) => (id === "me" ? "/files" : id === "shared" ? "/files?view=shared" : `/files?space=${encodeURIComponent(id)}`);
export const crumbHref = ({ id, spaceId }: FileCrumb) => (id ? `/files/${id}` : spaceHref(spaceId ?? "me"));
export const itemHref = ({ id, kind }: Pick<FileItem, "id" | "kind">) => (kind === "folder" ? `/files/${id}` : `/files/item/${id}`);
