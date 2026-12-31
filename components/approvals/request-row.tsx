"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { useNow } from "@/hooks/use-now";
import type { ApprovalItem } from "@/lib/api/types";
import { formatDateRange, formatDuration, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { currentStepOf, requestTitle } from "./request-text";

type RequestRowProps = {
  item: ApprovalItem;
  href: string;
  /** Opens the request without loading a new page. */
  onOpen?: () => void;
  isSelected?: boolean;
  /** Hide it on lists of the person's own requests. */
  showRequester?: boolean;
  children?: ReactNode;
};

/** One request in a list: type, person, amount or dates, then whatever the list adds. */
export function RequestRow({ item, href, onOpen, isSelected = false, showRequester = true, children }: RequestRowProps) {
  return (
    <div className={cn("relative flex flex-col gap-1 px-4 py-3 hover:bg-accent/60 sm:px-5", isSelected && "bg-accent before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-primary")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Link
          href={href}
          prefetch={false}
          aria-current={isSelected ? "true" : undefined}
          onNavigate={(event) => {
            if (!onOpen) return;
            event.preventDefault();
            onOpen();
          }}
          className="font-medium text-primary tabular-nums -outline-offset-2 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
        >
          {requestTitle(item)}
        </Link>
        <span className="font-medium break-all tabular-nums">
          {item.amount !== null ? formatMoney(item.amount) : item.dates && formatDateRange(item.dates.start, item.dates.end)}
        </span>
      </div>
      {showRequester && <p className="min-w-0 break-words">{[item.requester.name, item.unit?.name].filter(Boolean).join(", ")}</p>}
      {children}
    </div>
  );
}

/** "Waiting for 3 days", with a warning once the deadline has passed. */
export function WaitingTime({ item }: { item: ApprovalItem }) {
  const now = useNow();
  const step = currentStepOf(item);
  if (!step?.waitingSince) return null;
  const isOverdue = now !== null && step.deadlineAt !== null && now.getTime() > Date.parse(step.deadlineAt);
  return (
    <div className="type-small flex min-h-5.5 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
      {now && <span>Waiting for {formatDuration(now.getTime() - Date.parse(step.waitingSince))}</span>}
      {isOverdue && <StatusBadge status="overdue" />}
      {step.signedFor && <span>For {step.signedFor}</span>}
    </div>
  );
}

/** Matches three rows of a list. */
export function RequestRowsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div role="status" className="divide-y">
      <span className="sr-only">Loading requests</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} aria-hidden className="flex animate-pulse flex-col gap-2 px-4 py-3 sm:px-5">
          <div className="flex justify-between gap-4">
            <div className="h-5 w-40 rounded-sm bg-border/70" />
            <div className="h-5 w-24 rounded-sm bg-border/70" />
          </div>
          <div className="h-5 w-56 max-w-full rounded-sm bg-border/70" />
          <div className="h-4 w-32 rounded-sm bg-border/70" />
        </div>
      ))}
    </div>
  );
}
