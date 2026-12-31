import type { AccountState } from "@/lib/api/types";

export const ACCOUNT_TABS = ["all", "active", "invited", "blocked", "none"] as const;
/** The words of a search can be a name, so they are not in the address. */
export function readAccountQuery(params: URLSearchParams, search?: string) {
  const state = (["active", "invited", "blocked", "none"] as const).find((name) => name === params.get("state")) satisfies AccountState | undefined;
  const page = Number(params.get("page"));
  return { search: search || undefined, state, role: params.get("role") ?? undefined, orgNodeId: params.get("place") ?? undefined, page: Number.isInteger(page) && page > 1 ? page : undefined };
}
