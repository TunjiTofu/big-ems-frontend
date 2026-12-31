"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { DetailsList } from "@/components/shared/details-list";
import { FormDialog, LongTextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton, EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { Button } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { useSubmit } from "@/hooks/use-submit";
import { decideAccessChange, withdrawAccessChange } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { AccessChange } from "@/lib/api/types";
import type { Permission } from "@/lib/permissions";
import { permissionInfo } from "@/modules/admin/permission-catalogue";
import { useAdmin } from "../messages";

type Decision = { change: AccessChange; action: "approve" | "decline" };

export function AccessChangesScreen() {
  const { params, page, update, addressOf } = useListParams();
  const tab = params.get("tab") === "decided" ? "decided" : "waiting";
  const changes = useQuery({ ...queries.accessChanges({ tab, page }), placeholderData: keepPreviousData });
  const { done, run } = useAdmin();
  const [decision, setDecision] = useState<Decision | null>(null);
  const tabs = (counts?: { waiting: number; decided: number }) => [{ value: "waiting", label: "Waiting", count: counts?.waiting }, { value: "decided", label: "Decided", count: counts?.decided }];
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <PageHeader title="Sensitive access" description="Pay, bank details, medical records, private files and admin rights need two Super Admins: one asks and another approves." />
      <StatusTabs label="Sensitive access" value={tab} tabs={tabs(changes.data?.meta.counts)} hrefFor={(value) => addressOf({ tab: value === "waiting" ? null : value })} onChange={(value) => update({ tab: value === "waiting" ? null : value })} />
      <QueryView query={changes} skeleton={<DetailSkeleton />}>
        {({ data, meta }) => (
          <>
            {!meta.hasSecondAdmin && <Notice tone="warning">There is only one Super Admin, so nobody can approve sensitive access. Give the role to a second person.</Notice>}
            {data.length === 0 && <div className="rounded-lg border bg-card"><EmptyState>{tab === "waiting" ? "Nothing waits for a second Super Admin." : "Nothing has been decided yet."}</EmptyState></div>}
            {data.map((change) => <Change key={change.id} change={change} onDecide={(action) => setDecision({ change, action })} onWithdraw={() => void run(() => withdrawAccessChange(change.id), `${change.id} is withdrawn. Nothing has changed.`)} />)}
            {meta.total > meta.perPage && <Pagination meta={meta} onPageChange={(next) => update({ page: next > 1 ? next : null })} />}
          </>
        )}
      </QueryView>
      {decision && <DecideDialog key={decision.change.id + decision.action} {...decision} onClose={() => setDecision(null)} onDone={(text) => { setDecision(null); done(text); }} />}
    </div>
  );
}

function Change({ change, onDecide, onWithdraw }: { change: AccessChange; onDecide: (action: Decision["action"]) => void; onWithdraw: () => void }) {
  const { state, canDecide } = change;
  return (
    <SectionCard title={change.title} badge={<StatusBadge status={state === "waiting" ? (canDecide ? "awaiting_approval" : "waiting") : state} isYourTurn={canDecide} />}>
      <div className="flex flex-col gap-4">
        <DetailsList
          rows={[
            ["Asked by", <>{change.askedBy.name}, <RelativeTime value={change.askedAt} /></>], ["What", <ul key="what">{change.details.map((line) => <li key={line}>{line}</li>)}</ul>],
            ["It gives", change.sensitive.length > 0 && <ul key="gives">{change.sensitive.map((id) => <li key={id}>{permissionInfo(id as Permission).name}</li>)}</ul>], ["Reason", change.reason],
            [state === "withdrawn" ? "Withdrawn by" : "Decided by", change.decidedBy && change.decidedAt && <>{change.decidedBy}, <RelativeTime value={change.decidedAt} /></>], ["Comment", change.comment],
          ]}
        />
        {change.problem && <p className="text-muted-foreground">{change.problem}</p>}
        {(canDecide || change.canWithdraw) && (
          <div className="flex flex-wrap gap-2">
            {canDecide && <Button aria-label={`Approve: ${change.title}`} onClick={() => onDecide("approve")}>Approve</Button>}
            {canDecide && <Button variant="outline" aria-label={`Decline: ${change.title}`} onClick={() => onDecide("decline")}>Decline</Button>}
            {change.canWithdraw && <Button variant="outline" aria-label={`Withdraw: ${change.title}`} onClick={onWithdraw}>Withdraw</Button>}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

function DecideDialog({ change, action, onClose, onDone }: Decision & { onClose: () => void; onDone: (text: string) => void }) {
  const isApproval = action === "approve";
  const schema = z.object({ comment: z.string().trim().max(500, "Shorten the comment to 500 characters or fewer.").refine((text) => isApproval || text !== "", "Write why you are declining it.") });
  const form = useForm({ resolver: zodResolver(schema), mode: "onTouched", shouldFocusError: false, defaultValues: { comment: "" } });
  const { submit, ...state } = useSubmit(form, async ({ comment }) => {
    await decideAccessChange(change.id, { action, comment });
    onDone(`${isApproval ? "Approved" : "Declined"}: ${change.title}. ${change.askedBy.name} has been told.`);
  });
  return (
    <FormDialog
      open onOpenChange={(isOpen) => !isOpen && onClose()} title={`${isApproval ? "Approve" : "Decline"}: ${change.title}?`} description={isApproval ? "The access works at once. Your name is kept with this decision." : "Nothing changes. The person who asked sees your comment."}
      submitLabel={isApproval ? "Approve" : "Decline"} busyLabel="Saving…" onSubmit={submit} {...state}
    >
      <LongTextField form={form} name="comment" label="Comment" optional={isApproval} />
    </FormDialog>
  );
}
