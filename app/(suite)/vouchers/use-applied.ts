"use client";

import { useQueryClient } from "@tanstack/react-query";
import { queries } from "@/lib/api/queries";
import type { ApprovalDetail } from "@/lib/api/types";

/** Shows a changed voucher at once, and refreshes every list it is in. */
export function useApplied(id: string) {
  const queryClient = useQueryClient();
  return async (item: ApprovalDetail) => {
    queryClient.setQueryData(queries.approval(id).queryKey, { data: item });
    await queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "draft" && !(queryKey[1] === "one" && queryKey[2] === id) });
  };
}
