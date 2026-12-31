import type { FileKind, FileQuery } from "@/lib/api/types";

/** What an address asks for. The server uses it to load the list before the page is sent. */
export function readFileQuery(params: URLSearchParams, folderId?: string): FileQuery {
  const view = (["shared", "recent", "search"] as const).find((name) => name === params.get("view")) ?? "folder";
  const page = Number(params.get("page"));
  return {
    view, space: view === "folder" && !folderId ? (params.get("space") ?? "me") : undefined, folder: folderId, search: view === "search" ? (params.get("search") ?? undefined) : undefined,
    kind: (params.get("kind") as FileKind | null) ?? undefined, sort: params.get("sort") ?? undefined, page: Number.isInteger(page) && page > 1 ? page : undefined,
  };
}
