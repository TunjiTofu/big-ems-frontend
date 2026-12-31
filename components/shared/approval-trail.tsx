"use client";

import { CheckIcon, ClockIcon, CornerUpLeftIcon, MinusIcon, UserRoundCheckIcon, XIcon } from "lucide-react";
import { useNow } from "@/hooks/use-now";
import type { ApprovalStep } from "@/lib/api/types";
import { formatDateTime, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RelativeTime } from "./relative-time";
import { TONE_CLASSES, type StatusTone } from "./status";

type View = { label: string; tone: StatusTone; icon: typeof CheckIcon };

function viewOf(step: ApprovalStep, currentPersonId: string): View {
  switch (step.state) {
    case "done":
      return { label: "Done", tone: "success", icon: CheckIcon };
    case "returned":
      return { label: "Returned", tone: "warning", icon: CornerUpLeftIcon };
    case "declined":
      return { label: "Declined", tone: "danger", icon: XIcon };
    case "skipped":
      return { label: "Skipped", tone: "neutral", icon: MinusIcon };
    case "current":
      return step.person?.id === currentPersonId
        ? { label: "Your turn", tone: "your-turn", icon: UserRoundCheckIcon }
        : { label: "Waiting", tone: "progress", icon: ClockIcon };
    case "waiting":
      return { label: "Waiting", tone: "neutral", icon: ClockIcon };
  }
}

function Deadline({ step }: { step: ApprovalStep }) {
  const now = useNow();
  if (step.state !== "current") return null;
  const waiting = now && step.waitingSince ? formatDuration(now.getTime() - Date.parse(step.waitingSince)) : null;
  const isOverdue = now !== null && step.deadlineAt !== null && now.getTime() > Date.parse(step.deadlineAt);
  return (
    <p className="type-small text-muted-foreground tabular-nums">
      {waiting && <>Waiting for {waiting}. </>}
      {step.deadlineAt && (
        <span className={cn(isOverdue && "font-medium text-destructive")}>
          {isOverdue ? "Overdue since" : "Due"} {formatDateTime(step.deadlineAt)}
        </span>
      )}
    </p>
  );
}

/** Every step from submission to the final action. The same in every module. */
export function ApprovalTrail({ steps, currentPersonId }: { steps: ApprovalStep[]; currentPersonId: string }) {
  return (
    <ol className="flex flex-col">
      {steps.map((step, index) => {
        const { label, tone, icon: Icon } = viewOf(step, currentPersonId);
        return (
          <li
            key={step.id}
            aria-current={step.state === "current" ? "step" : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {index < steps.length - 1 && <span aria-hidden className="absolute top-7 bottom-0 left-3.5 w-px bg-border" />}
            <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", TONE_CLASSES[tone])}>
              <Icon className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="font-medium">{step.role}</p>
                <span className={cn("type-small rounded-sm px-2 py-0.5 font-medium", TONE_CLASSES[tone])}>{label}</span>
              </div>
              {step.person && (
                <p className="break-words">
                  {step.signedFor ? `${step.actedAt ? "Signed by " : ""}${step.person.name} for ${step.signedFor}` : step.person.name}
                </p>
              )}
              {step.actedAt && <p className="type-small text-muted-foreground"><RelativeTime value={step.actedAt} /></p>}
              <Deadline step={step} />
              {step.reason && <p className="type-small text-muted-foreground">{step.reason}</p>}
              {step.comment && <blockquote className="mt-1 border-l-2 pl-3 break-words">{step.comment}</blockquote>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** One line for lists: "Step 2 of 4 · With Group Finance". The submission itself is not a step. */
export function approvalTrailSummary(steps: ApprovalStep[], currentPersonId: string): string {
  const approvals = steps.filter((step) => step.role !== "Submitted");
  const ended = approvals.find((step) => step.state === "returned" || step.state === "declined");
  if (ended) return `${ended.state === "returned" ? "Returned" : "Declined"} by ${ended.role}`;
  const index = approvals.findIndex((step) => step.state === "current");
  if (index === -1) return approvals.every((step) => step.state !== "waiting") ? "All steps done" : "Not submitted";
  const current = approvals[index];
  const holder = current.person?.id === currentPersonId ? "you" : current.role;
  return `Step ${index + 1} of ${approvals.length} · With ${holder}`;
}

export function ApprovalTrailCompact({ steps, currentPersonId }: { steps: ApprovalStep[]; currentPersonId: string }) {
  return <span className="type-small text-muted-foreground">{approvalTrailSummary(steps, currentPersonId)}</span>;
}
