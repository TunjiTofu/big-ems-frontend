"use client";

import { useQuery } from "@tanstack/react-query";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { queries } from "@/lib/api/queries";
import { todayInLagos } from "@/lib/dates";
import { formatDateRange, formatNumber } from "@/lib/format";

export function LeaveBalanceWidget() {
  const balances = useQuery(queries.leaveBalances());
  return (
    <SectionCard title="Leave balance" link={{ label: "My leave", href: "/leave" }}>
      <QueryView query={balances} skeleton={<Skeleton className="h-12" />}>
        {({ data }) =>
          data.length === 0 ? (
            <p>No leave balance has been set for you. Ask Group HR.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.map((balance) => (
                <li key={balance.typeId}>
                  <p className="tabular-nums">
                    <strong className="type-page-title text-navy">{formatNumber(balance.remaining)}</strong> of {formatNumber(balance.entitled)} days left
                  </p>
                  <p className="type-small text-muted-foreground">{balance.name} leave{balance.sample && ". Sample figures until Group HR sets the real ones."}</p>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </SectionCard>
  );
}

export function AwayThisWeekWidget() {
  const { unitId } = useSession();
  const away = useQuery(queries.awayThisWeek(todayInLagos(), unitId));
  return (
    <SectionCard title="Away this week" link={{ label: "Calendar", href: "/leave/calendar" }}>
      <QueryView query={away} skeleton={<Skeleton className="h-16" />}>
        {({ data, meta }) =>
          data.length === 0 ? (
            <p>Nobody is away this week.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <ul className="divide-y">
                {data.map((person) => (
                  <li key={`${person.id}-${person.start}`} className="py-2 first:pt-0">
                    <p className="break-words">{person.name}</p>
                    <p className="type-small text-muted-foreground tabular-nums">{person.unit}, {formatDateRange(person.start, person.end)}</p>
                  </li>
                ))}
              </ul>
              {meta.total > data.length && <p className="type-small text-muted-foreground">And {formatNumber(meta.total - data.length)} more.</p>}
            </div>
          )
        }
      </QueryView>
    </SectionCard>
  );
}
