"use client";

import { UserRoundCheckIcon } from "lucide-react";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { useShellSummary } from "./use-shell-summary";

/** Shown on every screen while a deputy is approving for this person. */
export function DelegationBanner() {
  const { delegation } = useShellSummary();
  if (!delegation) return null;
  return (
    <div role="status" className="border-b bg-progress px-4 py-2 text-progress-foreground sm:px-6 print:hidden">
      <p className="flex flex-wrap items-center gap-x-3">
        <span className="flex min-w-0 items-start gap-2">
          <UserRoundCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{delegation.deputyName} is approving for you until {formatDate(delegation.endDate)}.</span>
        </span>
        <Link href="/profile#deputy" className="inline-flex min-h-11 items-center underline underline-offset-3 sm:min-h-6">Details</Link>
      </p>
    </div>
  );
}
