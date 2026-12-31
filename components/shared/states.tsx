import { CircleAlertIcon, InboxIcon, LockIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type Action = { label: string; onClick: () => void } | { label: string; href: string };

function StateAction({ action }: { action: Action }) {
  return "href" in action ? (
    <Link href={action.href} className={buttonVariants({ variant: "outline" })}>{action.label}</Link>
  ) : (
    <Button variant="outline" onClick={action.onClick}>{action.label}</Button>
  );
}

function State({ icon, children, action, role }: { icon: ReactNode; children: ReactNode; action?: Action; role?: "alert" }) {
  return (
    <div role={role} className="flex flex-col items-center gap-3 px-4 py-10 text-center [&_svg]:size-6 [&>svg]:text-muted-foreground">
      {icon}
      <p className="max-w-prose">{children}</p>
      {action && <StateAction action={action} />}
    </div>
  );
}

/** One sentence and, where it helps, one action. */
export function EmptyState({ children, action }: { children: ReactNode; action?: Action }) {
  return <State icon={<InboxIcon aria-hidden />} action={action}>{children}</State>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof ApiError ? error.message : "This could not be loaded. Try again in a moment.";
  return (
    <State role="alert" icon={<CircleAlertIcon aria-hidden />} action={{ label: "Try again", onClick: onRetry }}>
      {message}
    </State>
  );
}

export function NoPermission() {
  return (
    <State icon={<LockIcon aria-hidden />} action={{ label: "Go to home", href: "/" }}>
      You do not have permission to open this page. Ask your manager or BIG ICT if you need it.
    </State>
  );
}

/** Picks the no-permission or error state for a failed request. */
export function RequestFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return error instanceof ApiError && error.status === 403 ? <NoPermission /> : <ErrorState error={error} onRetry={onRetry} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-sm bg-border/70", className)} />;
}

function Loading({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

const rows = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Matches DataTable: rows on wide screens, cards on phones. */
export function TableSkeleton({ rowCount = 5, columnCount = 4 }: { rowCount?: number; columnCount?: number }) {
  return (
    <Loading label="Loading list" className="flex flex-col divide-y max-sm:gap-3 max-sm:divide-y-0">
      {rows(rowCount).map((row) => (
        <div key={row} className="flex gap-4 p-4 max-sm:flex-col max-sm:gap-2 max-sm:rounded-lg max-sm:border max-sm:bg-card">
          {rows(columnCount).map((column) => (
            <Skeleton key={column} className={cn("h-5 flex-1 max-sm:flex-none", column === 0 ? "max-sm:w-2/3" : "max-sm:w-1/2")} />
          ))}
        </div>
      ))}
    </Loading>
  );
}

/** Matches a detail page: content on the left, the trail on the right. */
export function DetailSkeleton() {
  return (
    <Loading label="Loading page" className="flex flex-col gap-6">
      <Skeleton className="h-8 w-60 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-64 rounded-lg lg:col-span-2" />
        <Skeleton className="h-64 rounded-lg" />
      </div>
    </Loading>
  );
}

export function FormSkeleton({ fieldCount = 4 }: { fieldCount?: number }) {
  return (
    <Loading label="Loading form" className="flex max-w-[720px] flex-col gap-5">
      {rows(fieldCount).map((field) => (
        <div key={field} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-11 rounded-md sm:h-9" />
        </div>
      ))}
    </Loading>
  );
}
