"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { EmptyState, TableSkeleton } from "@/components/shared/states";
import { useShellSummary } from "@/components/shell/use-shell-summary";
import { Button } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { useIsReady } from "@/hooks/use-is-ready";
import { ApiError } from "@/lib/api/client";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/api/notifications";
import { queries } from "@/lib/api/queries";
import type { Notification } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Keeps the API's order: newest day first, unread first within a day. */
function groupByDay(items: Notification[]) {
  const today = todayInLagos();
  const groups: { day: string; label: string; items: Notification[] }[] = [];
  for (const item of items) {
    const day = todayInLagos(new Date(item.at));
    let group = groups.find((candidate) => candidate.day === day);
    if (!group) {
      group = { day, label: day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : formatDate(day), items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

export function NotificationList() {
  const { page, update } = useListParams();
  const queryClient = useQueryClient();
  const { unreadNotifications } = useShellSummary();
  // The count loads in the browser, so the server never shows the button.
  const isReady = useIsReady();
  const list = useQuery({ ...queries.notifications(page), placeholderData: keepPreviousData });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["shell-summary"] }),
    ]);
  const readOne = useMutation({ mutationFn: (id: string) => markNotificationRead(id), onSettled: refresh });
  const readAll = useMutation({ mutationFn: () => markAllNotificationsRead(), onSuccess: refresh });

  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader
        title="Notifications"
        primaryAction={
          isReady && unreadNotifications > 0 && (
            <Button variant="outline" disabled={readAll.isPending} onClick={() => readAll.mutate()}>
              {readAll.isPending ? "Marking…" : "Mark all as read"}
            </Button>
          )
        }
      />
      {readAll.isError && (
        <p role="alert" className="text-destructive">{readAll.error instanceof ApiError ? readAll.error.message : "That did not work. Try again in a moment."}</p>
      )}
      <QueryView query={list} skeleton={<TableSkeleton columnCount={1} />}>
        {({ data, meta }) =>
          data.length === 0 ? (
            <div className="rounded-lg border bg-card"><EmptyState>You have no notifications.</EmptyState></div>
          ) : (
            <>
              {groupByDay(data).map((group) => (
                <section key={group.day} aria-labelledby={`day-${group.day}`} className="flex flex-col gap-2">
                  <h2 id={`day-${group.day}`} className="font-medium">{group.label}</h2>
                  <ul className="divide-y overflow-hidden rounded-lg border bg-card">
                    {group.items.map((item) => (
                      <li key={item.id} className="relative flex gap-3 px-4 py-3 hover:bg-accent/60 sm:px-5">
                        <span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full sm:mt-1.5", item.read ? "bg-transparent" : "bg-primary")} />
                        <div className="min-w-0">
                          <Link
                            href={item.href}
                            onClick={() => !item.read && readOne.mutate(item.id)}
                            className={cn("break-words after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2", !item.read && "font-semibold")}
                          >
                            {!item.read && <span className="sr-only">Unread: </span>}
                            {item.title}
                          </Link>
                          <p className="type-small text-muted-foreground"><RelativeTime value={item.at} /></p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <Pagination meta={meta} onPageChange={(next) => update({ page: next > 1 ? next : null })} />
            </>
          )
        }
      </QueryView>
    </div>
  );
}
