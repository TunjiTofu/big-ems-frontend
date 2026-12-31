"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import { queries } from "@/lib/api/queries";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatNumber } from "@/lib/format";
import { STAGE_LABELS } from "./rules";

export function MyAppraisalWidget() {
  const appraisals = useQuery(queries.myAppraisals());
  return (
    <SectionCard title="My appraisal" link={{ label: "See all", href: "/appraisals" }}>
      <QueryView query={appraisals} skeleton={<Skeleton className="h-12" />}>
        {({ data: { current: [task] } }) =>
          task === undefined ? (
            <p>You have no appraisal in progress.</p>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link href={`/appraisals/${task.id}`} className="font-medium text-primary hover:underline">{STAGE_LABELS[task.stage]}</Link>
                {/* Amber here means a task that is due from this person. */}
                {task.isYourTurn && <StatusBadge status="awaiting_approval" isYourTurn />}
                {task.dueDate < todayInLagos() && <StatusBadge status="overdue" />}
              </div>
              <p className="type-small text-muted-foreground tabular-nums">{task.cycle}, due {formatDate(task.dueDate)}</p>
            </div>
          )
        }
      </QueryView>
    </SectionCard>
  );
}

export function OverdueAppraisalsWidget() {
  const { unitId } = useSession();
  const overdue = useQuery(queries.overdueAppraisals(unitId));
  return (
    <SectionCard title="Overdue appraisals" link={{ label: "Team appraisals", href: "/appraisals/team" }}>
      <QueryView query={overdue} skeleton={<Skeleton className="h-16" />}>
        {({ data, meta }) =>
          meta.total === 0 ? (
            <p>No appraisals are overdue.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <ul className="divide-y">
                {data.map((task) => (
                  <li key={task.id} className="relative py-2 first:pt-0 hover:bg-accent/50">
                    <Link href={`/appraisals/${task.id}`} className="break-words text-primary after:absolute after:inset-0">{task.person.name}</Link>
                    <p className="type-small text-muted-foreground tabular-nums">{STAGE_LABELS[task.stage]}, was due {formatDate(task.dueDate)}</p>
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
