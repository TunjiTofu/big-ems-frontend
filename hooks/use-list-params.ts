"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

type Updates = Record<string, string | number | null | undefined>;

/**
 * Tabs, filters, sorting and page number live in the address, so views can be bookmarked and the
 * Back button works. Changing anything but the page returns to page 1.
 *
 * `update` changes the address without asking the server for the page again: the screen's own query
 * loads what is new. `addressOf` gives the same address for a link.
 */
export function useListParams() {
  const params = useSearchParams();
  const pathname = usePathname();

  const addressOf = useCallback(
    (updates: Updates) => {
      const next = new URLSearchParams(params);
      if (!("page" in updates)) next.delete("page");
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === undefined || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      return next.size ? `${pathname}?${next}` : pathname;
    },
    [params, pathname],
  );
  const update = useCallback(
    (updates: Updates, { replace = false } = {}) =>
      window.history[replace ? "replaceState" : "pushState"](null, "", addressOf(updates)),
    [addressOf],
  );

  const page = Number(params.get("page"));
  return { params, page: Number.isInteger(page) && page > 0 ? page : 1, sort: params.get("sort"), update, addressOf };
}
