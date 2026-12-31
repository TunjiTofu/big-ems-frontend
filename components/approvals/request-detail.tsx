"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef } from "react";
import { ApprovalActions } from "@/components/shared/approval-actions";
import { ApprovalTrail } from "@/components/shared/approval-trail";
import { PageHeader, type PageHeaderAction } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { DetailSkeleton, Skeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import { decideApproval } from "@/lib/api/approvals";
import { queries } from "@/lib/api/queries";
import type { ApprovalDetail } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { requestName } from "@/modules/registry";
import { DecisionInfo, KeyFacts } from "./decision-info";
import { currentStepOf, nextApproverOf, requestTitle, subjectOf, topUpOf, whatHappensNext } from "./request-text";

type RequestDetailProps = {
  id: string;
  /** `page` stands alone with its own title. `pane` sits beside the inbox list. */
  variant: "page" | "pane";
  /** Runs once the server has accepted the decision. */
  onDecided?: (item: ApprovalDetail) => Promise<void> | void;
  /** The page variant only: where Back leads, and what the module adds. */
  back?: { href: string; label: string };
  extras?: (item: ApprovalDetail) => { notice?: ReactNode; details?: ReactNode; primaryAction?: ReactNode; menu?: PageHeaderAction[] };
  /** Moves the keyboard and screen reader to the request when it opens over the list. */
  focusOnOpen?: boolean;
};

const PAST = { approve: "approved", return: "returned", decline: "declined" } as const;

export function RequestDetail({ id, variant, onDecided, back, extras, focusOnOpen = false }: RequestDetailProps) {
  const query = useQuery(queries.approval(id));
  return (
    <QueryView query={query} skeleton={variant === "page" ? <DetailSkeleton /> : <PaneSkeleton />}>
      {({ data }) => <Loaded item={data} variant={variant} onDecided={onDecided} back={back} extras={extras} focusOnOpen={focusOnOpen} />}
    </QueryView>
  );
}

function PaneSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <span className="sr-only">Loading request</span>
      <Skeleton className="h-7 w-64 max-w-full" />
      <Skeleton className="h-5 w-80 max-w-full" />
      <Skeleton className="h-28" />
      <Skeleton className="h-9 w-60" />
      <Skeleton className="h-40" />
    </div>
  );
}

function Loaded({ item, variant, onDecided, back = { href: "/", label: "Home" }, extras, focusOnOpen }: { item: ApprovalDetail } & Omit<RequestDetailProps, "id">) {
  const { me } = useSession();
  const queryClient = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnOpen) heading.current?.focus();
  }, [focusOnOpen]);

  const step = currentStepOf(item);
  const isYourTurn = (step?.person?.id === me.id && item.requester.id !== me.id) || (item.status === "awaiting_resumption" && item.requester.id === me.id) || (item.info.kind === "requisition" && item.info.actions.some((action) => action === "release" || action === "review")) || (item.info.kind === "voucher" && item.info.actions.includes("settle"));
  const status = <StatusBadge status={item.status} isYourTurn={isYourTurn} />;
  const from = (
    <>
      {[item.requester.name, item.unit?.name].filter(Boolean).join(", ")}. Sent <RelativeTime value={item.submittedAt} />
    </>
  );
  const ownDecision = item.outcome?.person.id === me.id ? item.outcome : null;

  const actions = ownDecision ? (
    <p role="status" className="rounded-lg border bg-card p-4">You {PAST[ownDecision.action]} this request at {formatDateTime(ownDecision.at)}.</p>
  ) : (
    <ApprovalActions
      record={`${topUpOf(item.info) ? "the top-up of " : ""}${requestName(item.module).toLowerCase()} ${item.id}`}
      confirm={item.status === "awaiting_room_check" ? { button: "Confirm rooms", busy: "Confirming…", explanation: `You are saying that the rooms and halls are free on these dates. It then goes to ${nextApproverOf(item) ?? "the requester"}.` } : undefined}
      subject={subjectOf(item)}
      nextApprover={nextApproverOf(item)}
      requesterId={item.requester.id}
      currentPersonId={me.id}
      approverId={step?.person?.id ?? null}
      outcome={item.outcome && { ...item.outcome, person: item.outcome.person.name }}
      onAct={async (action, comment) => {
        const { data } = await decideApproval(item.id, { stepId: step!.id, action, comment });
        await onDecided?.(data);
        queryClient.setQueryData(queries.approval(item.id).queryKey, { data });
        void queryClient.invalidateQueries();
      }}
      onRefresh={() => void queryClient.invalidateQueries()}
    />
  );
  const facts = (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <p>{whatHappensNext(item, me.id)}</p>
      <KeyFacts item={item} />
    </div>
  );
  const details = (
    <section aria-label="Details" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <DecisionInfo item={item} />
    </section>
  );
  const trail = (
    <section aria-labelledby="trail-title" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <h2 id="trail-title" className="type-section-title">Approval steps</h2>
      <ApprovalTrail steps={item.steps} currentPersonId={me.id} />
      {item.earlierSteps.length > 0 && (
        <details className="border-t pt-3">
          <summary className="min-h-11 cursor-pointer content-center text-primary sm:min-h-6">{item.info.kind === "voucher" && item.info.topUps.length > 0 ? "Before the top-up" : "Before it was sent again"}</summary>
          <div className="pt-3"><ApprovalTrail steps={item.earlierSteps} currentPersonId={me.id} /></div>
        </details>
      )}
    </section>
  );

  if (variant === "page") {
    const { notice, details: moduleDetails, primaryAction, menu } = extras?.(item) ?? {};
    return (
      <div className="flex flex-col gap-4 sm:gap-6">
        <PageHeader title={requestTitle(item)} status={status} description={from} back={back} primaryAction={primaryAction} menu={menu} />
        {notice}
        <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
            {facts}
            {actions}
            {details}
            {moduleDetails}
          </div>
          {trail}
        </div>
      </div>
    );
  }
  return (
    <article aria-labelledby="request-title" className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="request-title" ref={heading} tabIndex={-1} className="type-section-title outline-none">{requestTitle(item)}</h2>
          {status}
        </div>
        <p className="text-muted-foreground">{from}</p>
      </header>
      {facts}
      {actions}
      {details}
      {trail}
    </article>
  );
}
