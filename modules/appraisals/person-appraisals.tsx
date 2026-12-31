import Link from "next/link";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { AppraisalTask, PersonAppraisals as Appraisals } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatNumber } from "@/lib/format";
import { STAGE_LABELS } from "./rules";
import { daysLeft, holderText } from "./text";

/** One person's appraisals in progress and past scores. */
export function PersonAppraisals({ data: { current, past }, noneText }: { data: Appraisals; noneText: string }) {
  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-2">
      <SectionCard title="In progress" padded={current.length === 0}>
        {current.length === 0 ? <p>{noneText}</p> : <ul className="divide-y border-t">{current.map((task) => <li key={task.id}><CurrentRow task={task} /></li>)}</ul>}
      </SectionCard>
      <SectionCard title="Past scores" padded={past.length === 0}>
        {past.length === 0 ? (
          <p>There are no finished appraisals yet.</p>
        ) : (
          <ul className="divide-y border-t">
            {past.map((item) => (
              <li key={item.id} className="relative flex items-baseline justify-between gap-4 px-4 py-3 hover:bg-accent/60 sm:px-5">
                <Link href={`/appraisals/${item.id}`} className="font-medium text-primary after:absolute after:inset-0">{item.cycle}</Link>
                <span className="text-right tabular-nums">{item.score === null ? <span className="text-muted-foreground">Not finished</span> : <><strong>{formatNumber(item.score)}</strong> of 5, {item.band}</>}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function CurrentRow({ task }: { task: AppraisalTask }) {
  const today = todayInLagos();
  return (
    <div className="relative flex flex-col gap-1 px-4 py-3 hover:bg-accent/60 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/appraisals/${task.id}`} className="font-medium text-primary after:absolute after:inset-0">{task.cycle}</Link>
        {task.isYourTurn && <StatusBadge status="awaiting_approval" isYourTurn />}
        {task.dueDate < today && <StatusBadge status="overdue" />}
      </div>
      <p>{STAGE_LABELS[task.stage]}, with {holderText(task)}</p>
      <p className="type-small text-muted-foreground tabular-nums">Due {formatDate(task.dueDate)}, {daysLeft(task.dueDate, today).toLowerCase()}</p>
    </div>
  );
}
